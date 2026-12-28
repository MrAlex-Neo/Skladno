import type { Point, Shelf, ShelfPhoto } from './types.ts'

const isPhoto = (p: unknown): p is ShelfPhoto => {
  const x = p as ShelfPhoto
  return typeof x === 'object' && x !== null && typeof x.file === 'string' && x.width > 0 && x.height > 0
}

/** Читает shelf.json. Возвращает null, если файл повреждён, чтобы одна полка не ломала всю галерею. */
export function parseShelf(json: string): Shelf | null {
  try {
    const s = JSON.parse(json) as Shelf
    if (typeof s?.id !== 'string' || typeof s.createdAt !== 'number' || !Array.isArray(s.photos)) return null
    return {
      id: s.id,
      name: typeof s.name === 'string' ? s.name : '',
      createdAt: s.createdAt,
      status: s.status === 'saved' || s.status === 'review' ? s.status : 'draft',
      photos: s.photos.filter(isPhoto),
      ...(typeof s.point === 'string' ? { point: s.point } : {}),
      ...(s.mode === 'turn' || s.mode === 'walk' ? { mode: s.mode } : {}),
      ...(isPhoto(s.pano) ? { pano: s.pano } : {}),
    }
  } catch {
    return null
  }
}

/** Читает points.json. Повреждённые записи пропускает. */
export function parsePoints(json: string): Point[] {
  try {
    const list = JSON.parse(json) as Point[]
    return Array.isArray(list) ? list.filter((p) => typeof p?.id === 'string' && typeof p.name === 'string' && typeof p.createdAt === 'number') : []
  } catch {
    return []
  }
}
