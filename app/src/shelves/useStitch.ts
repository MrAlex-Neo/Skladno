import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

import { ShelfStitch, type StitchStatus } from '../../modules/shelf-stitch'
import { downInPhoto } from '@/capture/autoShutter'
import { motionAt, newPanoUri, photoUri, setPano } from './store'
import type { Shelf, ShootMode } from './types'

export type StitchState = { kind: 'idle' } | { kind: 'busy' } | { kind: 'error'; text: string; /** Не совпали фото gap и gap + 1, счёт с 1. */ gap?: number }

/** Так родной код узнаёт, что датчики этого не знают. */
const UNKNOWN = 1e9

const path = (uri: string) => decodeURI(uri.replace(/^file:\/\//, ''))

const message = (status: StitchStatus, photo: number, mode?: ShootMode): string => {
  switch (status) {
    case 'align_failed':
      return mode === 'walk' ? 'Фото не совпали. Держите телефон прямо на полку и шагайте вбок.' : 'Фото не совпали. Стойте на месте и только поворачивайтесь.'
    case 'out_of_memory':
      return 'Не хватило памяти. Закройте другие приложения и попробуйте ещё раз.'
    case 'write_failed':
      return 'Не удалось сохранить фото. Проверьте, есть ли место на телефоне.'
    case 'read_failed':
      return `Не удалось открыть фото ${photo + 1}.`
    default:
      return 'Не получилось собрать фото. Снимки сохранены.'
  }
}

// одна полка собирается один раз, даже если экран открыли дважды
const running = new Map<string, Promise<StitchState>>()

/** Полки, которые собираются прямо сейчас. */
let stitching: ReadonlySet<string> = new Set()
const listeners = new Set<() => void>()
const mark = (id: string, on: boolean) => {
  const next = new Set(stitching)
  if (on) next.add(id)
  else next.delete(id)
  stitching = next
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const useStitching = () => useSyncExternalStore(subscribe, () => stitching)

async function run(shelf: Shelf): Promise<StitchState> {
  const out = newPanoUri(shelf.id)
  try {
    const moments = motionAt(shelf.id, shelf.photos)
    const paths = shelf.photos.map((p) => path(photoUri(shelf, p)))
    const downs = moments.map((m) => (m ? downInPhoto(m.gravity) : [0, 0, 0]))
    const turns = moments.map((m) => (m && Number.isFinite(m.turn) ? (m.turn * Math.PI) / 180 : UNKNOWN))
    const shifts = shelf.photos.map((p) => p.shift ?? UNKNOWN)
    // у старых полок способ съёмки не записан: пробуем оба
    const modes: ShootMode[] = shelf.mode ? [shelf.mode] : ['turn', 'walk']
    let r = await ShelfStitch!.stitch(modes[0]!, paths, downs, turns, shifts, path(out))
    if (r.status === 'align_failed' && modes[1]) {
      const second = await ShelfStitch!.stitch(modes[1], paths, downs, turns, shifts, path(out))
      if (second.status === 'ok') r = second
    }
    console.log('склейка', shelf.mode, JSON.stringify(r))
    if (r.status !== 'ok') {
      const gap = r.status === 'align_failed' && r.photo > 0 && r.photo < shelf.photos.length ? r.photo : undefined
      return { kind: 'error', text: message(r.status, r.photo, shelf.mode), gap }
    }
    setPano(shelf.id, out, { width: r.width, height: r.height }, shelf.photos)
    return { kind: 'idle' }
  } catch (e) {
    console.warn(e)
    return { kind: 'error', text: message('failed', -1) }
  }
}

const keyOf = (shelf: Shelf) => `${shelf.id}:${shelf.photos.map((p) => p.file).join()}`
const needs = (shelf: Shelf) => !!ShelfStitch && !shelf.pano && shelf.photos.length > 1

/** Собирает фото или подключается к уже идущей сборке. */
export function stitchShelf(shelf: Shelf): Promise<StitchState> {
  if (!needs(shelf)) return Promise.resolve({ kind: 'idle' })
  const key = keyOf(shelf)
  const current = running.get(key)
  if (current) return current
  const job = run(shelf).finally(() => {
    running.delete(key)
    mark(shelf.id, false)
  })
  running.set(key, job)
  mark(shelf.id, true)
  return job
}

/** Собирает одно фото, если его ещё нет. */
export function useStitch(shelf: Shelf): { state: StitchState; retry: () => void } {
  const [state, setState] = useState<StitchState>({ kind: 'idle' })
  const key = keyOf(shelf)
  const needed = needs(shelf)
  // первый кадр экрана рисуется раньше, чем начнётся сборка
  const shown: StitchState = needed && state.kind === 'idle' ? { kind: 'busy' } : needed ? state : { kind: 'idle' }

  const start = useCallback(() => {
    let live = true
    setState({ kind: 'busy' })
    stitchShelf(shelf).then((s) => {
      if (live) setState(s)
    })
    return () => {
      live = false
    }
    // shelf меняется вместе с key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => (needed ? start() : undefined), [needed, start])
  return { state: shown, retry: start }
}
