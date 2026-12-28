import type { Shelf, ShelfPhoto, ShootMode } from './types.ts'

/** Ставит фото на место at, а без него в конец. Снимок посреди готовых рвёт цепочку сдвигов: у него и у соседа справа сдвиг неизвестен. */
export function placePhoto(photos: ShelfPhoto[], photo: ShelfPhoto, at?: number): ShelfPhoto[] {
  if (at === undefined || at >= photos.length) return [...photos, photo]
  const [next, ...rest] = photos.slice(at)
  return [...photos.slice(0, at), { ...photo, shift: undefined, bridge: true }, { ...next!, shift: undefined }, ...rest]
}

/** Место между left и left + 1 фото (счёт с 1) уже переснимали, и это не помогло. */
export const alreadyBridged = (photos: ShelfPhoto[], left: number) => !!photos[left - 1]?.bridge || !!photos[left]?.bridge

/** Автоспуск снимает не дальше 60% ширины кадра. Больше бывает, только если нажали кнопку сами. */
const MAX_SURE_SHIFT = 0.65

/**
 * Стык, которому нельзя верить, даже если фото склеились: счёт с 1, стык между ним и следующим фото.
 * На ряду одинаковых товаров далёкие снимки совпадают со сдвигом на несколько упаковок, и кусок полки пропадает.
 */
export function doubtfulPair(photos: ShelfPhoto[], mode?: ShootMode): number | undefined {
  if (mode !== 'walk') return undefined
  const i = photos.findIndex((p, k) => k > 0 && !p.checked && !p.bridge && !photos[k - 1]!.bridge && !(p.shift !== undefined && !p.rushed && Math.abs(p.shift) <= MAX_SURE_SHIFT))
  return i > 0 ? i : undefined
}

/** Полка собрана, и вопросов к ней нет. */
export const assembled = (shelf: Shelf) =>
  shelf.photos.length === 1 || (!!shelf.pano && !doubtfulPair(shelf.photos, shelf.mode))

/** Файл, который человек считает фото полки: собранный или единственный снимок. */
export const mainPhoto = (shelf: Shelf) => shelf.pano ?? shelf.photos[0]

/** Что мешает считать полку готовой. null: вопросов нет. */
export function problem(shelf: Shelf, stitching: boolean): string | null {
  if (shelf.status === 'draft') return 'Съёмка не закончена'
  if (stitching) return 'Собирается'
  const pair = shelf.pano && doubtfulPair(shelf.photos, shelf.mode)
  if (pair) return `Проверьте стык между ${pair}\u00a0и\u00a0${pair + 1}\u00a0фото`
  if (!assembled(shelf)) return 'Фото не собрано'
  return shelf.status === 'review' ? 'Не сохранена, впишите название' : null
}
