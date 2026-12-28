const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

/** plural(3, ['полка', 'полки', 'полок']) → 'полки' */
export function plural(n: number, forms: [string, string, string]): string {
  const d = n % 10
  const h = n % 100
  if (d === 1 && h !== 11) return forms[0]
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return forms[1]
  return forms[2]
}

export const shelfCount = (n: number) => `${n} ${plural(n, ['полка', 'полки', 'полок'])}`
export const pointCount = (n: number) => plural(n, ['торговая точка', 'торговые точки', 'торговых точек'])
export const photoCount = (n: number) => `${n} фото`

export function formatTime(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function formatDay(ts: number, now: number): string {
  const d = new Date(ts)
  const n = new Date(now)
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((start(n) - start(d)) / 86_400_000)
  if (days === 0) return 'Сегодня'
  if (days === 1) return 'Вчера'
  const year = d.getFullYear() === n.getFullYear() ? '' : ` ${d.getFullYear()}`
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year}`
}

/** Размер файлов: число и единица отдельно, число рисуем крупно. */
export function sizeParts(bytes: number): [string, string] {
  const mb = bytes / 1e6
  const short = (x: number) => (x > 0 && x < 10 ? Math.max(0.1, x).toFixed(1).replace('.', ',').replace(',0', '') : String(Math.round(x)))
  return mb >= 1000 ? [short(mb / 1000), 'ГБ'] : [short(mb), 'МБ']
}
export const formatSize = (bytes: number) => sizeParts(bytes).join('\u00a0')

export const formatDate = (ts: number) => `${new Date(ts).getDate()} ${MONTHS[new Date(ts).getMonth()]} ${new Date(ts).getFullYear()}`

/** «сегодня, 12:46» */
export const formatMoment = (ts: number, now: number) => `${formatDay(ts, now)}, ${formatTime(ts)}`

export const shelfName = (shelf: { name: string }) => shelf.name || 'Без названия'

/** Последние названия без повторов, чтобы не печатать их заново. */
export function recentNames(shelves: { id: string; name: string }[], except: string, max = 4): string[] {
  const names = shelves.filter((s) => s.id !== except && s.name && s.name !== 'Полка без названия').map((s) => s.name)
  return [...new Set(names)].slice(0, max)
}
