import * as Haptics from 'expo-haptics'
import { useKeepAwake } from 'expo-keep-awake'
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, AppState, BackHandler, Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native'
import { Image } from 'expo-image'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Camera, useCameraDevice, useCameraPermission, usePhotoOutput, type CameraRef } from 'react-native-vision-camera'

import type { Hint } from '@/capture/autoShutter'
import { loadMode, saveMode } from '@/capture/mode'
import { useAutoShutter } from '@/capture/useAutoShutter'
import { useShiftTracker } from '@/capture/useShiftTracker'
import { formatSize, photoCount, sizeParts } from '@/shelves/format'
import { addPhoto, createShelf, deleteShelf, freeSpace, getShelf, photoUri, removeLastPhoto, setStatus, usePoint, useShelf } from '@/shelves/store'
import type { Point, ShootMode } from '@/shelves/types'
import { useAccent } from '@/ui/accent'
import { Button, Head, IconButton, Note, Pair, Rail, Screen, Sheet, Tag, Title } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { Logo } from '@/ui/Logo'
import { ModeSwitch } from '@/ui/ModeSwitch'
import { C, T } from '@/ui/theme'

const HINTS: Record<ShootMode, Record<Hint, string>> = {
  turn: {
    start: 'Нажмите, чтобы начать',
    move: 'Поворачивайтесь вправо',
    hold: 'Замрите',
    back: 'Вернитесь немного назад',
    slower: 'Медленнее',
    level: 'Держите ровно',
    straight: 'Держите прямо',
    lost: 'Вернитесь немного назад',
  },
  walk: {
    start: 'Нажмите, чтобы начать',
    move: 'Шагайте вправо',
    hold: 'Замрите',
    back: 'Вернитесь немного назад',
    slower: 'Медленнее',
    level: 'Держите ровно',
    straight: 'Не поворачивайте телефон',
    lost: 'Вернитесь к прошлому фото',
  },
}

const TIPS: Record<ShootMode, string> = {
  turn: 'Стойте на месте, начните слева',
  walk: 'Полка в кадре по высоте, начните слева',
}

const wait = () => {}

/** Длинная полка с исходниками занимает до 150 МБ, и столько же нужно на сборку. */
const LOW_SPACE = 300e6

export default function Capture() {
  const router = useRouter()
  const params = useLocalSearchParams<{ id?: string; point?: string }>()
  const shelf = useShelf(params.id)
  const found = usePoint(shelf?.point ?? params.point)
  // при выходе полку могут удалить раньше, чем закроется экран
  const [point] = useState(found)
  const { hasPermission, requestPermission } = useCameraPermission()
  const [free, setFree] = useState(() => (params.id ? Infinity : freeSpace()))

  useEffect(() => {
    if (!hasPermission) requestPermission()
    // спрашиваем один раз при входе
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Сначала системный вопрос, а в настройки ведём, только если система его больше не показывает.
  const allow = async () => {
    if (!(await requestPermission())) Linking.openSettings()
  }

  // полку снимаем только в какой-то ТТ
  if (!point) return <Redirect href="/where" />

  if (!hasPermission) {
    return (
      <Screen head={<Head title="Skladno" onBack={() => router.back()} left={<Logo size={42} />} />} foot={<Button label="Разрешить камеру" icon="camera" onPress={allow} />}>
        <Rail />
        <Note title="Нужна камера" text="Skladno снимает полку и собирает её в одно фото. Фото остаются на этом телефоне." />
      </Screen>
    )
  }

  if (free < LOW_SPACE) {
    const [n, unit] = sizeParts(free)
    return (
      <Screen
        head={<Title title="Мало места" />}
        foot={
          <>
            <Button label="Выбрать, что удалить" icon="image" onPress={() => router.replace('/gallery')} />
            <Button label="Всё равно снять" icon="camera" tone="white" onPress={() => setFree(Infinity)} />
          </>
        }
      >
        <Rail />
        <Note top={C.red}>
          <View accessible accessibilityLabel={`Свободно ${formatSize(free)}`} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
            <Text style={[T.number, { fontSize: 84, lineHeight: 108, color: C.red }]}>{n}</Text>
            <Text style={T.strong}>{`${unit} свободно`}</Text>
          </View>
          <Text style={[T.body, { color: C.grey }]}>Этого может не хватить на длинную полку. Удалите старые полки или исходники.</Text>
        </Note>
      </Screen>
    )
  }
  return <CaptureCamera point={point} />
}

function CaptureCamera({ point }: { point: Point }) {
  const accent = useAccent()
  useKeepAwake()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const params = useLocalSearchParams<{ id?: string; gap?: string }>()
  /** Закрываем разрыв: один снимок между фото gap и gap + 1. */
  const gap = params.gap ? Number(params.gap) : undefined
  const focused = useIsFocused()
  const [foreground, setForeground] = useState(AppState.currentState === 'active')
  useEffect(() => {
    const sub = AppState.addEventListener('change', (x) => setForeground(x === 'active'))
    return () => sub.remove()
  }, [])
  const active = focused && foreground

  const [id, setId] = useState(params.id)
  const idRef = useRef(params.id)
  const shelf = useShelf(id)
  const count = shelf?.photos.length ?? 0
  // начатую полку доснимаем тем же способом
  const [picked, setPicked] = useState(loadMode)
  const mode = count > 0 ? (shelf?.mode ?? 'turn') : picked
  const choose = (m: ShootMode) => {
    setPicked(m)
    saveMode(m)
  }

  const device = useCameraDevice('back')
  // список камер приходит не сразу, поэтому об ошибке говорим, только если камеры нет долго
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    if (device) return setMissing(false)
    const t = setTimeout(() => setMissing(true), 3000)
    return () => clearTimeout(t)
  }, [device])
  const output = usePhotoOutput({ containerFormat: 'jpeg', quality: 0.92, qualityPrioritization: 'balanced' })
  const tracker = useShiftTracker()
  const outputs = useMemo(() => (mode === 'walk' ? [output, tracker.output] : [output]), [mode, output, tracker.output])
  const camera = useRef<CameraRef>(null)
  const [ready, setReady] = useState(false)
  const [torch, setTorch] = useState(false)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const busyRef = useRef(false)
  const leaving = useRef(false)
  const strip = useRef<ScrollViewInstance>(null)

  /** Свет и баланс белого фиксируем после первого фото, чтобы вся полка была одной яркости. */
  const lockLight = async () => {
    const c = camera.current?.controller
    if (!c || !device) return
    try {
      if (device.supportsExposureLocking) await c.lockCurrentExposure()
      if (device.supportsWhiteBalanceLocking) await c.lockCurrentWhiteBalance()
    } catch (e) {
      console.warn('Не удалось зафиксировать свет', e)
    }
  }

  const take = () => {
    if (busyRef.current || !ready || leaving.current) return
    busyRef.current = true
    setBusy(true)
    // сбрасываем до съёмки: телефон могут повести дальше, пока фото сохраняется
    void capture(shutter.reset())
  }

  /** Снято. Сохранять ли полку, человек решит на следующем экране. */
  const finish = () => {
    if (!idRef.current) return
    shutter.flush()
    leaving.current = true
    if (getShelf(idRef.current)?.status !== 'saved') setStatus(idRef.current, 'review')
    router.replace(`/preview/${idRef.current}`)
  }

  const capture = async (move: { shift?: number; rushed?: boolean }) => {
    try {
      const f = await output.capturePhotoToFile({ flashMode: 'off', enableShutterSound: false }, {})
      if (leaving.current) return
      const sideways = f.orientation === 'left' || f.orientation === 'right'
      idRef.current ??= createShelf(point.id, mode).id
      setId(idRef.current)
      await addPhoto(idRef.current, { uri: `file://${f.filePath}`, width: sideways ? f.height : f.width, height: sideways ? f.width : f.height, ...move }, gap)
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      if (gap) return finish()
      if (getShelf(idRef.current)?.photos.length === 1) await lockLight()
    } catch (e) {
      console.warn(e)
      shutter.undo()
      Alert.alert('Фото не сохранилось', 'Проверьте, хватает ли места на телефоне, и попробуйте ещё раз.')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const shutter = useAutoShutter({ mode, tracker, active: active && ready, started: count > 0, shelfId: () => idRef.current, onShoot: gap || asking ? wait : take })

  const leave = () => {
    leaving.current = true
    router.dismissTo('/')
  }
  const close = useCallback(() => {
    if (gap) return router.replace(`/preview/${params.id}`)
    const current = idRef.current
    if (current && getShelf(current)?.photos.length) return setAsking(true)
    leave()
    if (current) deleteShelf(current)
    // leave не меняется по смыслу
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, gap, params.id])

  // на Android системная «назад» спрашивает то же, что и крестик
  useEffect(() => {
    if (!focused) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => sub.remove()
  }, [focused, close])

  if (!device) {
    if (!missing) return <View style={{ flex: 1, backgroundColor: C.ink }} />
    return (
      <Screen head={<Head title={point.name} onBack={() => router.back()} />}>
        <Rail />
        <Note title="Камера не найдена" text="На этом телефоне нет задней камеры или она занята другим приложением." />
      </Screen>
    )
  }

  const warn = ['slower', 'back', 'level', 'straight', 'lost'].includes(shutter.hint)
  const text = !ready ? 'Включаю камеру' : busy ? 'Снимаю' : !shutter.available && count > 0 ? 'Нажимайте кнопку' : HINTS[mode][shutter.hint]

  const title = gap && ready && !busy ? (mode === 'walk' ? `Встаньте между ${gap}\u00a0и\u00a0${gap + 1}\u00a0фото` : `Наведите между ${gap}\u00a0и\u00a0${gap + 1}\u00a0фото`) : text
  const about = gap
    ? 'По краям кадра должны быть видны оба соседних фото'
    : count === 0
      ? `${TIPS[mode]}. ТТ: ${point.name}`
      : !shutter.available
        ? 'Соседние фото должны перекрываться наполовину'
        : shutter.hint === 'hold'
          ? 'Телефон снимет сам'
          : shutter.hint === 'back' || shutter.hint === 'lost'
            ? 'Иначе кусок полки пропадёт'
            : 'Когда окно заполнится, замрите'
  // Камера показывает ровно то, что попадёт на фото (3:4). На низких экранах края сверху и снизу срезаны.
  const view = Math.min((width * 4) / 3, height - insets.bottom - PANEL)
  const photos = shelf?.photos ?? []
  const thumb = (i: number) => photos[i] && shelf && <Image key={photos[i].file} source={photoUri(shelf, photos[i])} contentFit="cover" style={s.thumb} />
  const next = (
    <View accessible={false} style={s.window}>
      <View style={{ height: '100%', width: `${gap ? 0 : shutter.progress * 100}%`, backgroundColor: accent }} />
    </View>
  )

  const alarm = warn && !gap
  const paint = alarm ? { color: C.white } : undefined

  return (
    <View style={{ flex: 1, backgroundColor: C.wall }}>
      <StatusBar style="light" />
      <View style={{ height: view, backgroundColor: C.ink, overflow: 'hidden' }}>
        <Camera
          ref={camera}
          style={StyleSheet.absoluteFill}
          device={device}
          outputs={outputs}
          isActive={active}
          torchMode={device.hasTorch ? (torch && ready ? 'on' : 'off') : undefined}
          onStarted={() => setReady(true)}
          onStopped={() => setReady(false)}
          onError={(e) => console.warn('Камера:', e)}
        />
        <View style={[s.top, { top: insets.top + 8 }]}>
          <IconButton label="Закрыть съёмку" icon="close" solid onPress={close} />
          {device.hasTorch && <IconButton label={torch ? 'Выключить фонарик' : 'Включить фонарик'} icon="torch" solid color={torch ? accent : C.ink} onPress={() => setTorch(!torch)} />}
        </View>
      </View>
      <Rail />

      <View style={[s.panel, { paddingBottom: insets.bottom + 8 }]}>
        <Tag top={alarm ? C.ink : accent} style={[s.words, alarm && { backgroundColor: C.red }]}>
          <View accessibilityLiveRegion="polite" style={{ flex: 1 }}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[T.head, { fontSize: 30, lineHeight: 40 }, paint]}>{title}</Text>
            <Text numberOfLines={2} style={[T.small, { minHeight: 40 }, paint]}>{about}</Text>
          </View>
          {count > 0 && !gap && (
            <View accessible accessibilityLabel={`Снято ${photoCount(count)}`} style={{ alignItems: 'center' }}>
              <Text style={[T.number, { fontSize: 36, lineHeight: 46 }, paint]}>{count}</Text>
              <Text style={[T.small, { fontSize: 14 }, paint]}>фото</Text>
            </View>
          )}
        </Tag>

        {gap ? (
          <View>
            <Rail thin />
            <View style={[s.strip, { justifyContent: 'center' }]}>
              {thumb(gap - 1)}
              {next}
              {thumb(gap)}
            </View>
          </View>
        ) : count === 0 ? (
          <ModeSwitch mode={mode} onChange={choose} disabled={busy} />
        ) : (
          <View>
            <Rail thin />
            <View style={s.strip}>
              <ScrollView ref={strip} horizontal style={{ flexGrow: 0, flexShrink: 1 }} showsHorizontalScrollIndicator={false} onContentSizeChange={() => strip.current?.scrollToEnd()}>
                {photos.map((_, i) => thumb(i))}
              </ScrollView>
              {next}
            </View>
          </View>
        )}

        <View style={s.controls}>
          {gap || !count ? null : (
            <Pressable accessibilityRole="button" accessibilityLabel="Убрать последнее фото" disabled={busy} onPress={() => {
                if (!idRef.current) return
                removeLastPhoto(idRef.current)
                shutter.undo()
              }} style={s.side}>
              <Icon name="undo" />
              <Text style={T.medium}>Убрать</Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel="Сделать фото" disabled={busy || !ready} onPress={take} style={s.shutter}>
            <View style={[s.shutterIn, { backgroundColor: accent }, (busy || !ready) && { opacity: 0.5 }]} />
          </Pressable>
          {gap || !count ? null : (
            <Pressable accessibilityRole="button" disabled={busy} onPress={finish} style={[s.side, s.done]}>
              <Text style={[T.label, { color: C.white }]}>Готово</Text>
            </Pressable>
          )}
        </View>
      </View>

      <Sheet open={asking} title="Закончить позже?" text={`Снятые фото (${count}) останутся на телефоне. Съёмку можно продолжить с главного экрана.`} onClose={() => setAsking(false)}>
        <Button label="Продолжу позже" tone="ink" onPress={() => { setAsking(false); leave() }} />
        <Pair>
          <Button label="Удалить фото" tone="danger" onPress={() => { setAsking(false); leave(); if (idRef.current) deleteShelf(idRef.current) }} style={{ flex: 1 }} />
          <Button label="Снимать дальше" tone="white" onPress={() => setAsking(false)} style={{ flex: 1 }} />
        </Pair>
      </Sheet>
    </View>
  )
}

/** Самая малая высота панели под камерой, без нижнего отступа экрана. */
const PANEL = 296

const s = StyleSheet.create({
  top: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  panel: { flex: 1, justifyContent: 'space-between' },
  words: { marginHorizontal: 12, paddingHorizontal: 16, paddingTop: 2, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  strip: { height: 64, flexDirection: 'row', backgroundColor: C.off },
  thumb: { width: 48, height: 64 },
  window: { width: 60, height: 64, borderWidth: 3, borderColor: C.ink, backgroundColor: C.white },
  controls: { minHeight: 78, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', paddingHorizontal: 10 },
  side: { width: 104, height: 52, flexDirection: 'row', alignItems: 'center', gap: 8 },
  done: { borderRadius: 6, backgroundColor: C.ink, justifyContent: 'center' },
  shutter: { width: 78, height: 78, borderRadius: 39, borderWidth: 5, borderColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  shutterIn: { width: 58, height: 58, borderRadius: 29 },
})
