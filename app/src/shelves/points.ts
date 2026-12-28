import type { Point, Shelf } from './types.ts'

/** Папка для полок, снятых до появления торговых точек. */
export const NO_POINT = 'none'

export const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ')
const key = (name: string) => cleanName(name).toLowerCase().replaceAll('ё', 'е')

/** ТТ с таким же названием: регистр, лишние пробелы и ё не считаются отличием. */
export const samePoint = (points: Point[], name: string, except?: string) => points.find((p) => p.id !== except && key(p.name) === key(name))

/** Полки, чья ТТ неизвестна, складывает в папку «Без ТТ». */
export function assignPoints(points: Point[], shelves: Shelf[]): { points: Point[]; shelves: Shelf[]; moved: Shelf[] } {
  const known = new Set(points.map((p) => p.id))
  const lost = shelves.filter((s) => !s.point || !known.has(s.point))
  if (!lost.length) return { points, shelves, moved: [] }
  const moved = lost.map((s) => ({ ...s, point: NO_POINT }))
  const next = new Map(moved.map((s) => [s.id, s]))
  return {
    points: known.has(NO_POINT) ? points : [...points, { id: NO_POINT, name: 'Без ТТ', createdAt: Math.min(...lost.map((s) => s.createdAt)) }],
    shelves: shelves.map((s) => next.get(s.id) ?? s),
    moved,
  }
}

export type Folder = Point & { /** Сохранённые полки, новые первыми. */ shelves: Shelf[]; /** Когда в ТТ снимали последний раз. */ usedAt: number }

/** Папки ТТ: сначала та, где снимали последней. */
export function folders(points: Point[], shelves: Shelf[]): Folder[] {
  return points
    .map((p) => {
      const own = shelves.filter((s) => s.point === p.id)
      return { ...p, shelves: own.filter((s) => s.status === 'saved'), usedAt: Math.max(p.id === NO_POINT ? 0 : p.createdAt, ...own.map((s) => s.createdAt)) }
    })
    .sort((a, b) => b.usedAt - a.usedAt)
}
