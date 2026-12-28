import assert from 'node:assert/strict'
import { test } from 'vitest'

import { afterShot, downInPhoto, initialShutter, rateAxes, rollFrom, shiftFromShot, step, turnFrom, undoShot, type Hint, type ShutterState } from './autoShutter.ts'

function run(state: ShutterState, from: number, ms: number, m: { turn?: number; accel?: number; roll?: number | null }, dt = 20) {
  let shots = 0
  let hint: Hint = 'start'
  let t = from
  for (; t < from + ms; t += dt) {
    const turn = m.turn ?? 0
    const r = step(state, { t, turn, spin: Math.abs(turn), accel: m.accel ?? 0, roll: m.roll === undefined ? 0 : m.roll })
    state = r.state
    hint = r.hint
    if (r.shoot) {
      shots++
      state = afterShot(state)
    }
  }
  return { state, shots, hint, t }
}

test('без первого фото сам не снимает', () => {
  const a = run(initialShutter(), 0, 1000, { turn: 25 })
  const b = run(a.state, a.t, 3000, {})
  assert.equal(b.shots, 0)
  assert.equal(b.hint, 'start')
})
test('повернулись на 25° и замерли: ровно одно фото', () => {
  const a = run(initialShutter(true), 0, 1000, { turn: 25 })
  assert.equal(a.shots, 0)
  assert.equal(a.hint, 'hold')
  const b = run(a.state, a.t, 3000, {})
  assert.equal(b.shots, 1)
  assert.equal(b.hint, 'move')
})
test('влево тоже можно', () => {
  const a = run(initialShutter(true), 0, 1000, { turn: -25 })
  assert.equal(run(a.state, a.t, 1500, {}).shots, 1)
})
test('повернулись мало: ждёт', () => {
  const a = run(initialShutter(true), 0, 500, { turn: 20 })
  const b = run(a.state, a.t, 3000, {})
  assert.equal(b.shots, 0)
  assert.equal(b.hint, 'move')
})
test('проскочили: просит вернуться и снимает после возврата', () => {
  const a = run(initialShutter(true), 0, 1500, { turn: 30 })
  const b = run(a.state, a.t, 2000, {})
  assert.equal(b.shots, 0)
  assert.equal(b.hint, 'back')
  const c = run(b.state, b.t, 500, { turn: -30 })
  assert.equal(run(c.state, c.t, 1500, {}).shots, 1)
})
test('рука дрожит на месте: не снимает', () => assert.equal(run(initialShutter(true), 0, 5000, { accel: 0.2 }).shots, 0))
test('наклонён: ждёт, пока выровняют', () => {
  const a = run(initialShutter(true), 0, 1000, { turn: 25, roll: 15 })
  const b = run(a.state, a.t, 2000, { roll: 15 })
  assert.equal(b.shots, 0)
  assert.equal(b.hint, 'level')
  assert.equal(run(b.state, b.t, 1000, {}).shots, 1)
})
test('слишком быстро', () => assert.equal(run(initialShutter(true), 0, 300, { turn: 90 }).hint, 'slower'))
test('редкие показания на загруженном телефоне', () => {
  const a = run(initialShutter(true), 0, 1200, { turn: 23 }, 200)
  assert.equal(run(a.state, a.t, 3000, {}, 200).shots, 1)
})
test('после удаления фото угол считается от предыдущего', () => {
  const a = run(initialShutter(true), 0, 1000, { turn: 25 })
  const b = run(a.state, a.t, 1000, {})
  assert.equal(b.shots, 1)
  assert.equal(run(undoShot(b.state), b.t, 1500, {}).shots, 1)
  assert.equal(undoShot(initialShutter(true)).started, false)
})
test('поворот наклонённого телефона одинаков на iPhone и Android', () => {
  // телефон наклонён назад на 30°, поворот вправо 20° в секунду вокруг вертикали
  const g = { x: 0, y: -9.8 * Math.cos(Math.PI / 6), z: -9.8 * Math.sin(Math.PI / 6) }
  const w = { x: 0, y: -20 * Math.cos(Math.PI / 6), z: -20 * Math.sin(Math.PI / 6) }
  assert.ok(Math.abs(turnFrom(rateAxes({ alpha: w.z, beta: w.y, gamma: w.x }, 'ios'), g) - 20) < 1e-9)
  assert.ok(Math.abs(turnFrom(rateAxes({ alpha: w.x, beta: w.y, gamma: w.z }, 'android'), g) - 20) < 1e-9)
})
test('углы датчиков', () => {
  assert.equal(rollFrom(0, 1), null)
  assert.ok(Math.abs(rollFrom(9.8 * Math.sin(0.2), -9.8 * Math.cos(0.2))! - 11.46) < 0.1)
  assert.ok(Math.abs(turnFrom({ x: 0, y: -20, z: 0 }, { x: 0, y: -9.8, z: 0 }) - 20) < 1e-9)
  assert.deepEqual(downInPhoto({ x: 0, y: -9.8, z: 0 }).map((v) => v + 0), [0, 1, 0])
})

function walkRun(state: ShutterState, from: number, ms: number, pos0: number, speed: number, extra: { turn?: number; lost?: boolean } = {}) {
  let shots = 0
  let hint: Hint = 'start'
  let pos = pos0
  let shift: number | undefined
  let t = from
  for (; t < from + ms; t += 20) {
    pos += (speed * 20) / 1000
    const turn = extra.turn ?? 0
    const r = step(state, { t, turn, spin: Math.abs(turn), accel: 0, roll: 0, track: { pos, speed, lost: extra.lost ?? false, unsure: false } }, 'walk')
    state = r.state
    hint = r.hint
    if (r.shoot) {
      shots++
      shift = shiftFromShot(state)
      state = afterShot(state)
    }
  }
  return { state, shots, hint, t, pos, shift }
}
const begun = afterShot(initialShutter())

test('вдоль полки: прошли 45% кадра и замерли, одно фото и верный сдвиг', () => {
  const a = walkRun(begun, 0, 1500, 0, 0.3)
  assert.equal(a.shots, 0)
  const b = walkRun(a.state, a.t, 2000, a.pos, 0)
  assert.equal(b.shots, 1)
  assert.ok(Math.abs(b.shift! - 0.45) < 0.01)
})
test('вдоль полки: идут плавно и не останавливаются, не снимает, потом просит вернуться', () => {
  const a = walkRun(begun, 0, 2500, 0, 0.3)
  assert.equal(a.shots, 0)
  assert.equal(a.hint, 'back')
})
test('вдоль полки: повернули телефон', () => {
  const a = walkRun(begun, 0, 1500, 0, 0.3, { turn: 10 })
  const b = walkRun(a.state, a.t, 1500, a.pos, 0)
  assert.equal(b.shots, 0)
  assert.equal(b.hint, 'straight')
})
test('вдоль полки: место потеряно, не снимает и сдвиг не выдумывает', () => {
  const a = walkRun(begun, 0, 1500, 0, 0.3)
  const b = walkRun(a.state, a.t, 1500, a.pos, 0, { lost: true })
  assert.equal(b.shots, 0)
  assert.equal(b.hint, 'lost')
  assert.equal(shiftFromShot(b.state), undefined)
})
test('продолжили съёмку позже: сдвиг от старого фото неизвестен', () => assert.equal(shiftFromShot(initialShutter(true)), undefined))
test('неуверенный сдвиг запоминается до следующего фото', () => {
  const at = (t: number, unsure: boolean) => ({ t, turn: 0, spin: 0, accel: 0, roll: 0, track: { pos: 0.1, speed: 0.1, lost: false, unsure } })
  let { state } = step(initialShutter(true), at(0, true), 'walk')
  state = step(state, at(20, false), 'walk').state
  assert.equal(state.rushed, true)
  assert.equal(afterShot(state).rushed, false)
})
