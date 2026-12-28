import { useIsFocused } from 'expo-router'
import { useEffect } from 'react'
import { View } from 'react-native'
import Animated, { cancelAnimation, Easing, useAnimatedProps, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'

import { useAccent } from './accent'
import { C } from './theme'

const MovingPath = Animated.createAnimatedComponent(Path)
const MovingGradient = Animated.createAnimatedComponent(LinearGradient)

type Point = readonly [number, number]

/** За один круг проходит три волны и один порыв ветра, поэтому стык круга не виден. */
export const LOOP_MS = 5_700
const WAVES = 3
/** Поза, в которой логотип стоит, если в телефоне включено уменьшение движения. */
export const REST = 0.06
const TURN = 2 * Math.PI

const line = (x1: number, y1: number, x2: number, y2: number, n: number): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => [x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n])

const arc = (cx: number, cy: number, r: number, from: number, to: number, n: number): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
  })

/** Ровный ценник по точкам: верх спрятан под рейкой, внизу скруглены углы. */
const TAG = [
  ...line(16, 14, 84, 14, 1), ...line(84, 20, 84, 88, 14), ...arc(76, 88, 8, 0, 90, 5),
  ...line(76, 96, 24, 96, 16), ...arc(24, 88, 8, 90, 180, 5), ...line(16, 88, 16, 20, 14),
]
const LETTER = [
  ...line(66, 36, 44, 36, 6), ...arc(44, 45.5, 9.5, 270, 90, 12), ...line(44, 55, 56, 55, 4),
  ...arc(56, 64.5, 9.5, -90, 90, 12), ...line(56, 74, 34, 74, 6),
]

/**
 * Сдвигает точки так, будто ветер дует слева. У рейки ткань закреплена, к низу сдвиг растёт.
 * down: насколько ценник развернулся из-под рейки, wind: сила ветра. В обычном логотипе оба равны 1.
 */
function blow(points: Point[], phase: number, down: number, wind: number) {
  'worklet'
  const gust = 1 + 0.3 * Math.sin(TURN * phase)
  let d = ''
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i]!
    const v = Math.max(0, (y - 20) / 76)
    const wave = TURN * ((x - 16) / 60 + v * 0.5 - WAVES * phase)
    const px = x + wind * (11 * Math.pow(v, 1.3) * gust - 3 * v + 4 * v * Math.sin(wave - 1))
    const flat = y + wind * v * (5 * Math.sin(wave) - 5)
    const py = flat < 20 ? flat : 20 + (flat - 20) * down
    d += `${i ? 'L' : 'M'}${px.toFixed(2)} ${py.toFixed(2)}`
  }
  return d
}

/** Свет и тень складок. Полосы неизменны, а едет вся заливка: на одну волну за период. */
const SHADE_FROM = -1.25
const SHADE_TO = 2
const WAVE_X = 51.9
const WAVE_Y = 20.5
const SHADES = Array.from({ length: 53 }, (_, i) => {
  const at = i / 52
  const light = Math.cos(TURN * (SHADE_FROM + (SHADE_TO - SHADE_FROM) * at))
  return { at, color: light > 0 ? '#FFFFFF' : '#000000', opacity: Math.abs(light) * (light > 0 ? 0.18 : 0.2) }
})

type FlagProps = { size: number; phase: SharedValue<number>; down?: SharedValue<number>; wind?: SharedValue<number>; rail?: boolean }

/** Сам рисунок. Движением управляет тот, кто его показывает: логотип или заставка. */
export function Flag({ size, phase, down, wind, rail = true }: FlagProps) {
  const accent = useAccent()
  const tag = useAnimatedProps(() => ({ d: `${blow(TAG, phase.value, down?.value ?? 1, wind?.value ?? 1)}Z` }))
  const letter = useAnimatedProps(() => ({ d: blow(LETTER, phase.value, down?.value ?? 1, wind?.value ?? 1) }))
  const shade = useAnimatedProps(() => {
    const shift = (WAVES * phase.value) % 1
    return {
      x1: 16 + WAVE_X * (SHADE_FROM + shift),
      y1: 20 + WAVE_Y * (SHADE_FROM + shift),
      x2: 16 + WAVE_X * (SHADE_TO + shift),
      y2: 20 + WAVE_Y * (SHADE_TO + shift),
    }
  })

  return (
    <View accessible={false} style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 100 100" fill="none">
        <Defs>
          <MovingGradient id="shade" gradientUnits="userSpaceOnUse" animatedProps={shade}>
            {SHADES.map((s) => <Stop key={s.at} offset={s.at} stopColor={s.color} stopOpacity={s.opacity} />)}
          </MovingGradient>
        </Defs>
        <MovingPath animatedProps={tag} fill={accent} />
        <MovingPath animatedProps={letter} stroke={C.white} strokeWidth={11} />
        <MovingPath animatedProps={tag} fill="url(#shade)" />
        {rail && <Path d="M4 6H96V20H4Z" fill={C.ink} />}
      </Svg>
    </View>
  )
}

/** Знак: ценник с буквой S висит на рейке и колышется на ветру, как флаг. */
export function Logo({ size }: { size: number }) {
  // под другим экраном не двигаем: камере нужны все силы телефона
  const focused = useIsFocused()
  const still = useReducedMotion()
  const phase = useSharedValue(REST)

  useEffect(() => {
    if (!focused || still) return
    // продолжаем с того места, где остановились, чтобы не было рывка
    const from = phase.value % 1
    phase.value = from
    phase.value = withRepeat(withTiming(from + 1, { duration: LOOP_MS, easing: Easing.linear }), -1)
    return () => cancelAnimation(phase)
  }, [focused, still, phase])

  return <Flag size={size} phase={phase} />
}
