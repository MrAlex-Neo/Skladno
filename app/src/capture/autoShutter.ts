import type { ShootMode } from '../shelves/types.ts'
import type { Track } from './track.ts'

/**
 * Автоспуск «сдвинься и замри». Первое фото человек делает кнопкой.
 *
 * С места (turn): гироскоп считает угол поворота от прошлого фото.
 * Вдоль полки (walk): камера следит, насколько сместилась картинка, см. track.ts.
 *
 * Набрался нужный нахлёст и телефон замер, значит снимаем. Ушли слишком далеко:
 * просим вернуться, иначе соседние фото не склеить.
 */
export type MotionSample = {
  /** время датчика, мс */
  t: number
  /** скорость поворота вправо вокруг вертикали, градусов в секунду */
  turn: number
  /** общая скорость поворота, градусов в секунду */
  spin: number
  /** ускорение без силы тяжести, м/с² */
  accel: number
  /** наклон вбок, градусы; null, если телефон смотрит вверх или вниз */
  roll: number | null
  /** Сдвиг картинки, нужен только при проходе вдоль полки. */
  track?: Track | null
}

export type Hint = 'start' | 'move' | 'hold' | 'slower' | 'level' | 'back' | 'straight' | 'lost'

export type ShutterState = {
  started: boolean
  /** Место от начала съёмки: градусы поворота или проценты ширины кадра. */
  heading: number
  /** Места, где сделаны фото. */
  shots: number[]
  /** Угол поворота от прошлого фото. */
  yaw: number
  /** Съёмку продолжили позже: где телефон относительно прошлого фото, неизвестно. */
  resumed: boolean
  lost: boolean
  /** После прошлого фото телефон вели слишком быстро или сдвиг определился неуверенно: на одинаковых товарах слежение могло сбиться. */
  rushed: boolean
  stillMs: number
  spin: number
  accel: number
  lastT: number | null
}

const SMOOTH_MS = 120
const STILL = { spin: 4, accel: 0.35 }
const TOO_FAST = 60
const STILL_MS = 400
const MAX_ROLL = 8
const MAX_GAP_MS = 250
/** Шаг между фото. Поворот в градусах: кадр видит примерно 53°, нахлёст от 65 до 30%. Проход в процентах ширины кадра. */
export const STEP = { turn: { min: 18, max: 36 }, walk: { min: 35, max: 60 } }
/** При проходе телефон держат прямо на полку, градусы. */
const MAX_YAW = 10
/** Проценты ширины кадра в секунду. */
const WALK_STILL = 5
const WALK_FAST = 90

export const initialShutter = (started = false): ShutterState => ({
  started,
  heading: 0,
  shots: started ? [0] : [],
  yaw: 0,
  resumed: started,
  lost: false,
  rushed: false,
  stillMs: 0,
  spin: 0,
  accel: 0,
  lastT: null,
})

export const afterShot = (s: ShutterState): ShutterState => ({ ...s, started: true, shots: [...s.shots, s.heading], yaw: 0, resumed: false, rushed: false, stillMs: 0 })

export const undoShot = (s: ShutterState): ShutterState => {
  const shots = s.shots.slice(0, -1)
  return { ...s, shots, started: shots.length > 0, stillMs: 0 }
}

/** Сдвиг от прошлого фото в долях ширины кадра, если камера его проследила. */
export const shiftFromShot = (s: ShutterState): number | undefined => (s.shots.length && !s.resumed && !s.lost ? (s.heading - s.shots.at(-1)!) / 100 : undefined)

export const stepFromShot = (s: ShutterState) => Math.abs(s.heading - (s.shots.at(-1) ?? s.heading))

/** Сколько пройдено до следующего фото, от 0 до 1. Округлено, чтобы экран не перерисовывался на каждом показании. */
export const progressOf = (s: ShutterState, mode: ShootMode) => (s.started ? Math.round(Math.min(1, stepFromShot(s) / STEP[mode].min) * 20) / 20 : 0)

export function step(prev: ShutterState, m: MotionSample, mode: ShootMode = 'turn'): { state: ShutterState; hint: Hint; shoot: boolean } {
  // после паузы (экран свернули) не засчитываем пропущенное время
  const dt = prev.lastT === null ? 0 : Math.min(Math.max(m.t - prev.lastT, 0), MAX_GAP_MS)
  const k = prev.lastT === null ? 1 : dt / (SMOOTH_MS + dt)
  const turned = (m.turn * dt) / 1000
  const walk = mode === 'walk'
  const s: ShutterState = {
    ...prev,
    lastT: m.t,
    heading: walk ? (m.track ? m.track.pos * 100 : prev.heading) : prev.heading + turned,
    yaw: prev.yaw + turned,
    lost: walk && (!m.track || m.track.lost),
    spin: prev.spin + (m.spin - prev.spin) * k,
    accel: prev.accel + (m.accel - prev.accel) * k,
  }
  if (!s.started) return { state: s, hint: 'start', shoot: false }

  const done = stepFromShot(s)
  const speed = walk ? Math.abs(m.track?.speed ?? 0) * 100 : 0
  const level = m.roll === null || Math.abs(m.roll) <= MAX_ROLL
  const straight = !walk || Math.abs(s.yaw) <= MAX_YAW
  const inRange = !s.lost && done >= STEP[mode].min && done <= STEP[mode].max
  const still = s.spin < STILL.spin && s.accel < STILL.accel && speed < WALK_STILL
  s.stillMs = inRange && still && level && straight ? s.stillMs + dt : 0

  if (speed > WALK_FAST || (walk && m.track?.unsure)) s.rushed = true
  const fast = s.spin > TOO_FAST || speed > WALK_FAST
  const hint: Hint = s.lost ? 'lost' : done > STEP[mode].max ? 'back' : fast ? 'slower' : !straight ? 'straight' : !level ? 'level' : inRange ? 'hold' : 'move'
  return { state: s, hint, shoot: s.stillMs >= STILL_MS }
}

/** Наклон вбок по направлению силы тяжести. Знак не зависит от того, куда система направляет ось. */
export function rollFrom(x: number, y: number): number | null {
  if (Math.hypot(x, y) < 5) return null
  return (Math.atan2(x, Math.abs(y)) * 180) / Math.PI
}

type XYZ = { x: number; y: number; z: number }

/** Скорость вращения по осям телефона. expo-sensors на iPhone отдаёт alpha вокруг z, а на Android вокруг x. */
export function rateAxes(r: { alpha: number; beta: number; gamma: number }, os: string): XYZ {
  return os === 'ios' ? { x: r.gamma, y: r.beta, z: r.alpha } : { x: r.alpha, y: r.beta, z: r.gamma }
}

/** Часть вращения вокруг вертикали. Вправо положительная. rate: градусы в секунду вокруг осей телефона. */
export function turnFrom(rate: XYZ, gravity: XYZ): number {
  const g = Math.hypot(gravity.x, gravity.y, gravity.z)
  return g < 1 ? 0 : (rate.x * gravity.x + rate.y * gravity.y + rate.z * gravity.z) / g
}

/** Направление вниз в осях снимка (x вправо, y вниз, z вперёд). Нужно, чтобы готовое фото стояло ровно. */
export function downInPhoto(g: XYZ): [number, number, number] {
  const n = Math.hypot(g.x, g.y, g.z)
  if (n < 1) return [0, 0, 0]
  const k = (g.y < 0 ? 1 : -1) / n
  return [g.x * k, -g.y * k, -g.z * k]
}
