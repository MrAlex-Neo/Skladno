import { DeviceMotion } from 'expo-sensors'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'

import { appendMotion } from '@/shelves/store'
import type { ShootMode } from '@/shelves/types'
import { afterShot, initialShutter, progressOf, rateAxes, rollFrom, shiftFromShot, step, turnFrom, undoShot, type Hint } from './autoShutter'
import type { useShiftTracker } from './useShiftTracker'

const round = (x: number | undefined | null) => Math.round((x ?? 0) * 1000) / 1000

/** Слушает датчики, пока active, и вызывает onShoot. Если снять сейчас нельзя, попросит снова на следующем показании. Запись датчиков сохраняется рядом с фото. */
export function useAutoShutter({ mode, tracker, active, started, shelfId, onShoot }: { mode: ShootMode; tracker: ReturnType<typeof useShiftTracker>; active: boolean; started: boolean; shelfId: () => string | undefined; onShoot: () => void }) {
  const [hint, setHint] = useState<Hint>(started ? 'move' : 'start')
  const [progress, setProgress] = useState(0)
  const [available, setAvailable] = useState(true)
  const state = useRef(initialShutter(started))
  const { latest, setShots } = tracker
  const samples = useRef<number[][]>([])
  const shoot = useRef(onShoot)
  const idOf = useRef(shelfId)
  useEffect(() => {
    shoot.current = onShoot
    idOf.current = shelfId
  })

  const flush = useCallback(() => {
    const id = idOf.current()
    if (id) appendMotion(id, samples.current)
    samples.current = []
  }, [])

  useEffect(() => {
    if (!active) return
    setShots(state.current.shots.length)
    let gone = false
    let sub: { remove: () => void } | undefined
    DeviceMotion.isAvailableAsync().then((ok) => {
      if (gone) return
      setAvailable(ok)
      if (!ok) return
      DeviceMotion.setUpdateInterval(20)
      sub = DeviceMotion.addListener((m) => {
        const { acceleration: a, rotationRate: r, accelerationIncludingGravity: g, rotation: o } = m
        // время самого датчика: на загруженном телефоне показания приходят пачками
        const t = g?.timestamp ? g.timestamp * 1000 : Date.now()
        // порядок: время получения, время датчика (мс), ускорение xyz, скорость поворота, сила тяжести xyz, углы
        if (state.current.started) samples.current.push([Date.now(), round(t), round(a?.x), round(a?.y), round(a?.z), round(r?.alpha), round(r?.beta), round(r?.gamma), round(g?.x), round(g?.y), round(g?.z), round(o?.alpha), round(o?.beta), round(o?.gamma)])
        const next = step(state.current, {
          t,
          turn: r && g ? turnFrom(rateAxes(r, Platform.OS), g) : 0,
          spin: r ? Math.hypot(r.alpha, r.beta, r.gamma) : 0,
          accel: a ? Math.hypot(a.x, a.y, a.z) : 0,
          roll: g ? rollFrom(g.x, g.y) : null,
          // без свежей картинки сдвиг неизвестен
          track: latest.current && Date.now() - latest.current.at < 700 ? latest.current : null,
        }, mode)
        state.current = next.state
        setHint(next.hint)
        setProgress(progressOf(next.state, mode))
        // если камера ещё сохраняет прошлое фото, снимем сразу, как освободится
        // onShoot сам вызывает reset, он и запоминает угол снимка
        if (next.shoot) shoot.current()
      })
    })
    return () => {
      gone = true
      sub?.remove()
      state.current = { ...state.current, lastT: null, stillMs: 0 }
      flush()
    }
  }, [active, flush, mode, latest, setShots])

  /** Запоминает место снимка. Возвращает сдвиг от прошлого, если он известен, и можно ли ему верить. */
  const reset = useCallback(() => {
    const shift = mode === 'walk' ? shiftFromShot(state.current) : undefined
    const rushed = state.current.rushed || undefined
    state.current = afterShot(state.current)
    setShots(state.current.shots.length)
    setHint('move')
    setProgress(0)
    return { shift, rushed }
  }, [mode, setShots])

  const undo = useCallback(() => {
    state.current = undoShot(state.current)
    setShots(state.current.shots.length)
  }, [setShots])

  return { hint, progress, available, reset, undo, flush }
}
