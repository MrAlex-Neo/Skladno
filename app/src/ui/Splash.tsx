import { useEffect, useState } from 'react'
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import { Flag, LOOP_MS, REST } from './Logo'
import { C, T } from './theme'

/** Длина заставки и момент, когда логотип улетает в шапку, в секундах. */
const END = 4
const LEAVE = 3.2

/** Размеры на заставке и в шапке главного экрана: логотип должен сесть точно на своё место. */
const BIG = 200
const SMALL = 42
const WORD = 62

const part = (t: number, a: number, b: number) => {
  'worklet'
  return Math.min(1, Math.max(0, (t - a) / (b - a)))
}
const out = (x: number) => {
  'worklet'
  return 1 - Math.pow(1 - x, 3)
}
const inOut = (x: number) => {
  'worklet'
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}
/** С лёгким перелётом, как ткань, которая упала и подпрыгнула. */
const drop = (x: number) => {
  'worklet'
  return 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2)
}
const mix = (a: number, b: number, k: number) => {
  'worklet'
  return a + (b - a) * k
}

/** Проигрывает заставку с указанной секунды до конца. */
function play(time: SharedValue<number>, from: number, onEnd: () => void) {
  time.value = from
  time.value = withTiming(END, { duration: (END - from) * 1000, easing: Easing.linear }, (done) => {
    if (done) scheduleOnRN(onEnd)
  })
}

/**
 * Заставка поверх главного экрана: выезжает рейка, на ней разворачивается ценник,
 * потом логотип улетает в шапку, а рейка съезжает вниз и открывает экран.
 * Касание сразу переходит к последней части.
 */
export function Splash({ onEnd }: { onEnd: () => void }) {
  const { width, height, fontScale } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const still = useReducedMotion()
  const time = useSharedValue(still ? LEAVE - 1.2 : 0)
  // начинает с той же позы, что и логотип в шапке, поэтому в конце они совпадают
  const phase = useSharedValue(REST)

  useEffect(() => {
    if (still) {
      const timer = setTimeout(onEnd, 1200)
      return () => clearTimeout(timer)
    }
    phase.value = withRepeat(withTiming(REST + 1, { duration: LOOP_MS, easing: Easing.linear }), -1)
    play(time, 0, onEnd)
    return () => {
      cancelAnimation(time)
      cancelAnimation(phase)
    }
  }, [still, time, phase, onEnd])

  const skip = () => {
    if (still) return onEnd()
    if (time.value >= LEAVE) return
    play(time, LEAVE, onEnd)
  }

  // шапка главного экрана, см. Head в controls.tsx. Слово меряем: крупный шрифт телефон увеличивает неравномерно
  const [title, setTitle] = useState({ width: 0, height: T.head.lineHeight * fontScale })
  const row = Math.max(48, title.height)
  const headBottom = insets.top + 6 + row + 8
  const logoTop = insets.top + 6 + (row - SMALL) / 2
  const wordTop = insets.top + 6 + (row - title.height) / 2
  const wordLeft = 16 + SMALL + 8 + 4

  const top = height * 0.3
  const left = (width - BIG) / 2

  const down = useDerivedValue(() => Math.max(0.001, drop(part(time.value, 0.55, 1.23))))
  const wind = useDerivedValue(() => 1 + 0.6 * (1 - part(time.value, 0.72, 1.74)))

  const cloth = useAnimatedStyle(() => {
    const go = inOut(part(time.value, LEAVE, LEAVE + 0.46))
    return {
      opacity: time.value > 0.56 ? 1 : 0,
      transform: [
        { translateX: mix(left, 16, go) },
        { translateY: mix(top, logoTop, go) },
        { scale: mix(1, SMALL / BIG, go) },
      ],
    }
  })
  // рейка сначала во всю ширину, потом сжимается до размера логотипа
  const rail = useAnimatedStyle(() => {
    const go = inOut(part(time.value, LEAVE, LEAVE + 0.46))
    const tight = inOut(part(time.value, 0.435, 1.015))
    const size = mix(BIG, SMALL, go) / 100
    const w = mix(width, 92 * size, tight)
    const x = mix(mix(-width, 0, out(part(time.value, 0, 0.46))), mix(left, 16, go) + 4 * size, tight)
    return { transform: [{ translateX: x }, { translateY: mix(top, logoTop, go) + 6 * size }, { scaleX: w / width }, { scaleY: size / (BIG / 100) }] }
  })
  const wordWidth = useSharedValue(0)
  const word = useAnimatedStyle(() => {
    const go = inOut(part(time.value, LEAVE, LEAVE + 0.46))
    const rise = 30 * (1 - out(part(time.value, 1.09, 1.52)))
    return {
      opacity: part(time.value, 1.09, 1.38),
      transform: [
        // в полёте обходит логотип справа
        { translateX: mix(0, wordLeft, go) + 40 * Math.sin(Math.PI * go) },
        { translateY: mix(top + BIG + 14 + rise, wordTop, go) },
        { scale: mix(1, wordWidth.value && title.width ? title.width / wordWidth.value : T.head.fontSize / WORD, go) },
      ],
    }
  })
  // до полёта слово стоит по центру
  const align = useAnimatedStyle(() => ({
    transform: [{ translateX: mix((width - wordWidth.value) / 2, 0, inOut(part(time.value, LEAVE, LEAVE + 0.46))) }],
  }))

  const open = useDerivedValue(() => inOut(part(time.value, LEAVE + 0.3, LEAVE + 0.72)))
  const curtain = useAnimatedStyle(() => ({ transform: [{ translateY: mix(headBottom, height + 20, open.value) }] }))
  const edge = useAnimatedStyle(() => ({ opacity: open.value > 0 ? 1 : 0 }))
  // под ней уже стоит настоящая шапка с таким же логотипом
  const cover = useAnimatedStyle(() => ({ opacity: 1 - part(time.value, LEAVE + 0.55, END - 0.02) }))

  return (
    <View accessible accessibilityLabel="Skladno" onStartShouldSetResponder={() => true} onResponderGrant={skip} style={[StyleSheet.absoluteFill, s.clip]}>
      <Animated.View style={[s.at, { width, height: height + 20, backgroundColor: C.wall }, curtain]}>
        <Animated.View style={[{ height: 12, backgroundColor: C.ink }, edge]} />
      </Animated.View>
      <Animated.View needsOffscreenAlphaCompositing style={[StyleSheet.absoluteFill, cover]}>
        <View style={{ height: headBottom, backgroundColor: C.wall }} />
        <Animated.View style={[s.at, cloth]}>
          <Flag size={BIG} phase={phase} down={down} wind={wind} rail={false} />
        </Animated.View>
        <Animated.View style={[s.at, { width, height: (14 * BIG) / 100, backgroundColor: C.ink }, rail]} />
        <View style={s.at}>
          <Text numberOfLines={1} onLayout={(e) => setTitle({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })} style={[T.head, s.ghost]}>Skladno</Text>
        </View>
        <Animated.View style={[s.at, align]}>
          <Animated.Text
            numberOfLines={1}
            onLayout={(e) => { wordWidth.value = e.nativeEvent.layout.width }}
            style={[T.head, s.origin, { fontSize: WORD, lineHeight: (T.head.lineHeight * WORD) / T.head.fontSize }, word]}
          >
            Skladno
          </Animated.Text>
        </Animated.View>
      </Animated.View>
    </View>
  )
}

const s = StyleSheet.create({
  ghost: { opacity: 0 },
  clip: { overflow: 'hidden' },
  origin: { transformOrigin: 'top left' },
  at: { position: 'absolute', left: 0, top: 0, transformOrigin: 'top left' },
})
