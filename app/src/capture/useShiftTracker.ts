import { useCallback, useMemo, useRef } from 'react'
import { CommonResolutions, useFrameOutput, type Frame } from 'react-native-vision-camera'
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets'

import { makeThumb, newTracker, shrink, syncShots, track, type Track, type Tracker } from './track'

const FRAME_MS = 60

type Store = { shelfTracker?: { session: number; busyUntil: number; state: Tracker } }

/** Смотрит на живую картинку камеры и сообщает, насколько телефон сдвинулся вдоль полки. */
export function useShiftTracker() {
  const latest = useRef<(Track & { at: number }) | null>(null)
  const session = useMemo(() => Date.now(), [])
  // сколько фото уже снято: по этому числу поток камеры понимает, что текущий кадр стал снимком
  const shots = useMemo(() => createSynchronizable<number>(0), [])

  const report = useCallback((r: Track) => {
    latest.current = { ...r, at: Date.now() }
  }, [])

  const onFrame = useCallback(
    (frame: Frame) => {
      'worklet'
      try {
        const store = globalThis as Store
        const now = Date.now()
        let s = store.shelfTracker
        if (!s || s.session !== session) {
          s = { session, busyUntil: 0, state: newTracker() }
          store.shelfTracker = s
        }
        if (now < s.busyUntil) return
        s.busyUntil = now + FRAME_MS
        // первая плоскость кадра в формате yuv и есть яркость
        const plane = frame.getPlanes()[0]
        if (!plane) return
        const luma = shrink(new Uint8Array(plane.getPixelBuffer()), plane.width, plane.height, plane.bytesPerRow, 1)
        const r = track(s.state, makeThumb(luma), now)
        syncShots(s.state, shots.getBlocking())
        scheduleOnRN(report, r)
      } finally {
        frame.dispose()
      }
    },
    [session, shots, report],
  )

  const output = useFrameOutput({
    targetResolution: CommonResolutions.VGA_4_3,
    pixelFormat: 'yuv',
    enablePhysicalBufferRotation: true,
    onFrame,
    onFrameDropped: ignore,
  })

  const setShots = useCallback((n: number) => shots.setBlocking(n), [shots])
  return { output, latest, setShots }
}

// пропуск кадров здесь обычное дело: сдвиг считается не по каждому
const ignore = () => {}
