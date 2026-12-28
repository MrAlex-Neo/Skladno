import { Directory, File, Paths } from 'expo-file-system'
import { useSyncExternalStore } from 'react'
import { Platform } from 'react-native'

import { rateAxes, turnFrom } from '@/capture/autoShutter'
import { parsePoints, parseShelf } from './parse'
import { assembled, mainPhoto, placePhoto } from './photos'
import { assignPoints, cleanName, samePoint } from './points'
import type { Point, Shelf, ShelfPhoto, ShootMode } from './types'

/*
 * documents/shelves/<id>/shelf.json    описание полки
 * documents/shelves/<id>/<photo>.jpg   исходные фото
 * documents/shelves/<id>/motion.json   запись датчиков, нужна для склейки
 * documents/points.json                торговые точки
 */
const root = new Directory(Paths.document, 'shelves')

type State = { shelves: Shelf[]; points: Point[] }
let state: State | null = null
const listeners = new Set<() => void>()

const dirOf = (id: string) => new Directory(root, id)
export const photoUri = (shelf: Shelf, photo: { file: string }) => new File(dirOf(shelf.id), photo.file).uri

/** Пишем рядом и переименовываем, чтобы обрыв записи не испортил файл. */
function writeSafe(dir: Directory, name: string, data: unknown) {
  const tmp = new File(dir, `${name}.tmp`)
  tmp.writeSync(JSON.stringify(data))
  tmp.moveSync(new File(dir, name), { overwrite: true })
}

const writeShelf = (shelf: Shelf) => writeSafe(dirOf(shelf.id), 'shelf.json', shelf)
const writePoints = (points: Point[]) => writeSafe(Paths.document, 'points.json', points)

function loadPoints(): Point[] {
  for (const name of ['points.json', 'points.json.tmp']) {
    const file = new File(Paths.document, name)
    const found = file.exists ? parsePoints(file.textSync()) : []
    if (found.length) return found
  }
  return []
}

function load(): State {
  const next = assignPoints(loadPoints(), loadShelves())
  if (next.moved.length) {
    try {
      writePoints(next.points)
      next.moved.forEach(writeShelf)
    } catch (e) {
      // не страшно: при следующем запуске полки снова попадут в «Без ТТ»
      console.warn(e)
    }
  }
  return next
}

function loadShelves(): Shelf[] {
  if (!root.exists) root.create({ intermediates: true, idempotent: true })
  const found: Shelf[] = []
  for (const entry of root.list()) {
    if (!(entry instanceof Directory)) continue
    // tmp остаётся, если телефон выключился между записью и переименованием
    for (const name of ['shelf.json', 'shelf.json.tmp']) {
      const file = new File(entry, name)
      const shelf = file.exists ? parseShelf(file.textSync()) : null
      if (shelf) {
        found.push({ ...shelf, photos: shelf.photos.filter((p) => new File(entry, p.file).exists), pano: shelf.pano && new File(entry, shelf.pano.file).exists ? shelf.pano : undefined })
        break
      }
    }
  }
  return found.sort((a, b) => b.createdAt - a.createdAt)
}

const now = () => (state ??= load())
const all = () => now().shelves
const allPoints = () => now().points

function commit(next: Partial<State>) {
  state = { ...now(), ...next }
  listeners.forEach((l) => l())
}

function put(shelf: Shelf) {
  writeShelf(shelf)
  commit({ shelves: [shelf, ...all().filter((s) => s.id !== shelf.id)].sort((a, b) => b.createdAt - a.createdAt) })
}

export const getShelf = (id: string) => all().find((s) => s.id === id)

export function createShelf(point: string, mode?: ShootMode): Shelf {
  const createdAt = Date.now()
  const shelf: Shelf = { id: `${createdAt}-${Math.random().toString(36).slice(2, 8)}`, name: '', createdAt, status: 'draft', photos: [], mode, point }
  dirOf(shelf.id).create({ intermediates: true })
  put(shelf)
  return shelf
}

/** Забирает файл фото в папку полки. at: место среди снятых, без него в конец. */
export async function addPhoto(id: string, src: { uri: string; width: number; height: number; shift?: number; rushed?: boolean }, at?: number) {
  const takenAt = Date.now()
  const target = new File(dirOf(id), `${takenAt}-${Math.random().toString(36).slice(2, 6)}.jpg`)
  const source = new File(src.uri)
  await source.move(target)
  const shelf = getShelf(id)
  if (!shelf) throw new Error('Полка не найдена')
  // имя берём из target: после move сам source указывает на новое место
  dropPano(shelf)
  put({ ...shelf, pano: undefined, photos: placePhoto(shelf.photos, { file: target.uri.split('/').pop()!, width: src.width, height: src.height, takenAt, shift: src.shift, rushed: src.rushed }, at) })
}

function dropPano(shelf: Shelf) {
  const file = shelf.pano && new File(dirOf(shelf.id), shelf.pano.file)
  if (file?.exists) file.delete()
}

export const newPanoUri = (id: string) => new File(dirOf(id), `pano-${Date.now()}.jpg`).uri

/** Запоминает готовое фото. false, если за время склейки набор фото изменился. */
export function setPano(id: string, uri: string, size: { width: number; height: number }, photos: ShelfPhoto[]): boolean {
  const shelf = getShelf(id)
  const same = shelf?.photos.map((p) => p.file).join() === photos.map((p) => p.file).join()
  if (!shelf || !same) {
    const file = new File(uri)
    if (file.exists) file.delete()
    return false
  }
  dropPano(shelf)
  put({ ...shelf, pano: { file: uri.split('/').pop()!, ...size } })
  return true
}

type Moment = { gravity: { x: number; y: number; z: number }; turn: number }

/** Сила тяжести и угол поворота (градусы от начала записи) в момент каждого фото, из записи датчиков. */
export function motionAt(id: string, photos: ShelfPhoto[]): (Moment | null)[] {
  let rows: number[][] = []
  try {
    const file = new File(dirOf(id), 'motion.json')
    if (file.exists) rows = (JSON.parse(file.textSync()) as number[][]).filter((r) => r.length >= 11)
  } catch {}
  const out: (Moment | null)[] = photos.map(() => null)
  const near = photos.map(() => 1500)
  let turn = 0
  let last: number | null = null
  for (const r of rows) {
    const gravity = { x: r[8]!, y: r[9]!, z: r[10]! }
    const dt = last === null ? 0 : r[1]! - last
    last = r[1]!
    // большой пропуск: съёмку прерывали, угол за это время неизвестен
    turn = dt < 0 || dt > 1000 ? NaN : turn + (turnFrom(rateAxes({ alpha: r[5]!, beta: r[6]!, gamma: r[7]! }, Platform.OS), gravity) * dt) / 1000
    photos.forEach((p, i) => {
      const d = Math.abs(r[0]! - p.takenAt)
      if (d < near[i]!) {
        near[i] = d
        out[i] = { gravity, turn }
      }
    })
  }
  return out
}

/** Оставляет первые count фото, остальные удаляет. */
export function keepPhotos(id: string, count: number) {
  const shelf = getShelf(id)
  if (!shelf || shelf.photos.length <= count) return
  dropPano(shelf)
  put({ ...shelf, pano: undefined, photos: shelf.photos.slice(0, count) })
  for (const p of shelf.photos.slice(count)) {
    const file = new File(dirOf(id), p.file)
    if (file.exists) file.delete()
  }
}

export const removeLastPhoto = (id: string) => keepPhotos(id, Math.max(0, (getShelf(id)?.photos.length ?? 0) - 1))

export function setStatus(id: string, status: Shelf['status']) {
  const shelf = getShelf(id)
  if (shelf && shelf.status !== status) put({ ...shelf, status })
}

/** Человек подтвердил стык между фото left и left + 1. */
export function confirmPair(id: string, left: number) {
  const shelf = getShelf(id)
  if (shelf) put({ ...shelf, photos: shelf.photos.map((p, i) => (i === left ? { ...p, checked: true } : p)) })
}

export function renameShelf(id: string, name: string) {
  const shelf = getShelf(id)
  const clean = cleanName(name)
  if (shelf && clean && shelf.name !== clean) put({ ...shelf, name: clean })
}

/** Без названия полка не сохраняется. */
export function saveShelf(id: string, name: string): boolean {
  const shelf = getShelf(id)
  const clean = cleanName(name)
  if (!shelf || !clean) return false
  put({ ...shelf, name: clean, status: 'saved' })
  return true
}

/** Удаляет полки вместе с исходниками. Папки ТТ остаются. */
export function deleteShelves(ids: string[]) {
  const gone = new Set<string>()
  try {
    for (const id of ids) {
      const dir = dirOf(id)
      if (dir.exists) dir.delete()
      gone.add(id)
    }
  } finally {
    // если на середине случился сбой, список всё равно совпадает с тем, что на диске
    commit({ shelves: all().filter((s) => !gone.has(s.id)) })
  }
}
export const deleteShelf = (id: string) => deleteShelves([id])

/** Новая ТТ, а если такая уже есть, то она. */
export function createPoint(name: string): Point {
  const same = samePoint(allPoints(), name)
  if (same) return same
  const createdAt = Date.now()
  const point = { id: `${createdAt}-${Math.random().toString(36).slice(2, 8)}`, name: cleanName(name), createdAt }
  const points = [...allPoints(), point]
  writePoints(points)
  commit({ points })
  return point
}

export function renamePoint(id: string, name: string) {
  const clean = cleanName(name)
  if (!clean || samePoint(allPoints(), clean, id)) return
  const points = allPoints().map((p) => (p.id === id ? { ...p, name: clean } : p))
  writePoints(points)
  commit({ points })
}

/** Удаляет ТТ и все полки в ней. */
export function deletePoint(id: string) {
  deleteShelves(all().filter((s) => s.point === id).map((s) => s.id))
  const points = allPoints().filter((p) => p.id !== id)
  writePoints(points)
  commit({ points })
}

const sizeOf = (file: File) => (file.exists ? file.size : 0)

/** Сколько занимает фото полки и сколько всё, из чего оно собрано. */
export function shelfSize(shelf: Shelf): { photo: number; sources: number } {
  const dir = dirOf(shelf.id)
  if (!dir.exists) return { photo: 0, sources: 0 }
  const main = mainPhoto(shelf)?.file
  let photo = 0
  let sources = 0
  for (const entry of dir.list()) {
    if (!(entry instanceof File)) continue
    if (entry.name === main) photo += sizeOf(entry)
    else if (!entry.name.startsWith('shelf.json')) sources += sizeOf(entry)
  }
  return { photo, sources }
}

/** Исходники можно удалять, только когда полка собрана, проверена и сохранена. */
export const canDropSources = (shelf: Shelf) => shelf.status === 'saved' && !!shelf.pano && assembled(shelf)

/** Удаляет исходники готовых полок. Панорамы остаются. */
export function dropSources() {
  const ready = all().filter(canDropSources)
  const done = new Map<string, Shelf>()
  try {
    for (const shelf of ready) {
      const next = { ...shelf, photos: [] }
      // сначала описание: если файлы удалятся не все, их уберёт следующее нажатие
      writeShelf(next)
      done.set(shelf.id, next)
      for (const entry of dirOf(shelf.id).list()) {
        if (entry instanceof File && entry.name !== shelf.pano!.file && !entry.name.startsWith('shelf.json')) entry.delete()
      }
    }
  } finally {
    commit({ shelves: all().map((s) => done.get(s.id) ?? s) })
  }
}

export const freeSpace = () => Paths.availableDiskSpace

/** Дописывает запись датчиков к уже сохранённой: съёмку могли прервать и продолжить. */
export function appendMotion(id: string, samples: number[][]) {
  if (!samples.length || !dirOf(id).exists) return
  const file = new File(dirOf(id), 'motion.json')
  let old: number[][] = []
  try {
    if (file.exists) old = JSON.parse(file.textSync())
  } catch {}
  file.writeSync(JSON.stringify([...old, ...samples]))
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const useShelves = () => useSyncExternalStore(subscribe, all)
export const usePoints = () => useSyncExternalStore(subscribe, allPoints)
export const usePoint = (id: string | undefined) => usePoints().find((p) => p.id === id)
export const useShelf = (id: string | undefined) => useShelves().find((s) => s.id === id)
