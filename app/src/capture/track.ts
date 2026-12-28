/**
 * Слежение за сдвигом картинки, когда человек идёт вдоль полки.
 *
 * Каждый кадр камеры уменьшается до 72×96 точек и сравнивается с прошлым кадром:
 * на сколько всё сместилось. Сдвиги складываются. Чтобы ошибка не копилась,
 * результат каждый раз уточняется по последнему снятому фото, пока оно ещё видно.
 *
 * Код выполняется в потоке камеры, поэтому функции помечены 'worklet'.
 */
export const TW = 72
export const TH = 96
const HW = TW / 2
const HH = TH / 2

/** Уменьшенный кадр без общей яркости: остаются только детали. */
export type Thumb = { full: Float32Array; half: Float32Array }

/** Соседние кадры без рывка похожи почти полностью. */
const SAME = 0.92

export type Tracker = {
  last: Thumb | null
  lastT: number
  /** Сколько прошла камера вправо от начала, в долях ширины кадра. */
  pos: number
  /** Сглаженная скорость, доли ширины в секунду. */
  speed: number
  lost: boolean
  /** Сколько кадров подряд сдвиг не определился. */
  misses: number
  shots: { thumb: Thumb; pos: number }[]
}

export type Track = { pos: number; speed: number; lost: boolean; /** Сдвиг за этот кадр мог определиться неверно: подходит несколько мест. */ unsure: boolean }

export function newTracker(): Tracker {
  'worklet'
  return { last: null, lastT: 0, pos: 0, speed: 0, lost: false, misses: 0, shots: [] }
}

/** Убирает плавные перепады яркости, оставляет детали. */
function details(src: Float32Array, w: number, h: number): Float32Array {
  'worklet'
  const R = 3
  const sum = new Float32Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) {
      row += src[y * w + x]!
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1]! + row
    }
  }
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R)
    const y1 = Math.min(h, y + R + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R)
      const x1 = Math.min(w, x + R + 1)
      const s = sum[y1 * (w + 1) + x1]! - sum[y0 * (w + 1) + x1]! - sum[y1 * (w + 1) + x0]! + sum[y0 * (w + 1) + x0]!
      const v = src[y * w + x]! - s / ((x1 - x0) * (y1 - y0))
      // яркие блики и чёрные щели не должны перевешивать всё остальное
      out[y * w + x] = v > 40 ? 40 : v < -40 ? -40 : v
    }
  }
  return out
}

/** luma: яркость 0..255, TW×TH, картинка стоит вертикально. */
export function makeThumb(luma: Float32Array): Thumb {
  'worklet'
  const half = new Float32Array(HW * HH)
  for (let y = 0; y < HH; y++) {
    for (let x = 0; x < HW; x++) {
      const i = y * 2 * TW + x * 2
      half[y * HW + x] = (luma[i]! + luma[i + 1]! + luma[i + TW]! + luma[i + TW + 1]!) / 4
    }
  }
  return { full: details(luma, TW, TH), half: details(half, HW, HH) }
}

/** Похожесть b, сдвинутого на (dx, dy) влево и вверх, на a. От -1 до 1. */
function similarity(a: Float32Array, b: Float32Array, w: number, h: number, dx: number, dy: number, stepBy: number): number {
  'worklet'
  const x0 = Math.max(0, dx)
  const x1 = Math.min(w, w + dx)
  const y0 = Math.max(0, dy)
  const y1 = Math.min(h, h + dy)
  let ab = 0
  let aa = 0
  let bb = 0
  for (let y = y0; y < y1; y += stepBy) {
    const ra = y * w
    const rb = (y - dy) * w - dx
    // при шаге 2 строки берутся в шахматном порядке, чтобы не терять вертикальные края
    for (let x = x0 + (stepBy > 1 ? (y >> 1) & 1 : 0); x < x1; x += stepBy) {
      const p = a[ra + x]!
      const q = b[rb + x]!
      ab += p * q
      aa += p * p
      bb += q * q
    }
  }
  // ровная стена без деталей: сравнивать нечего
  const n = ((x1 - x0) * (y1 - y0)) / (stepBy * stepBy)
  if (n < 40 || aa < n * 4 || bb < n * 4) return 0
  return ab / Math.sqrt(aa * bb)
}

/** Ищет лучший сдвиг вокруг (cx, cy). Все числа в точках уменьшенного кадра этого уровня. */
function search(a: Float32Array, b: Float32Array, w: number, h: number, cx: number, cy: number, rx: number, ry: number, stepBy: number) {
  'worklet'
  let best = -2
  let bx = cx
  let by = cy
  for (let dy = cy - ry; dy <= cy + ry; dy++) {
    for (let dx = cx - rx; dx <= cx + rx; dx++) {
      if (Math.abs(dx) > w * 0.8 || Math.abs(dy) > h * 0.5) continue
      const s = similarity(a, b, w, h, dx, dy, stepBy)
      if (s > best) {
        best = s
        bx = dx
        by = dy
      }
    }
  }
  // доля точки: вершина параболы по соседним сдвигам
  let fx = 0
  if (best > 0) {
    const l = similarity(a, b, w, h, bx - 1, by, stepBy)
    const r = similarity(a, b, w, h, bx + 1, by, stepBy)
    const k = l - 2 * best + r
    if (k < -1e-6) fx = Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / k))
  }
  return { x: bx + fx, y: by, score: best }
}

/** Сдвиг между двумя уменьшенными кадрами: сначала грубо, потом точно. near: где искать, в точках кадра. */
function between(a: Thumb, b: Thumb, near: number, rx: number, ry: number) {
  'worklet'
  const c = search(a.half, b.half, HW, HH, Math.round(near / 2), 0, rx, ry, 1)
  return search(a.full, b.full, TW, TH, Math.round(c.x * 2), c.y * 2, 1, 1, 1)
}

/** Ищет прошлое фото по всему кадру. null, если его не видно или подходит несколько мест сразу: так бывает с одинаковыми товарами. */
function find(shot: Thumb, now: Thumb): number | null {
  'worklet'
  const R = Math.floor(HW * 0.6)
  const scores: number[] = []
  let best = -R
  for (let dx = -R; dx <= R; dx++) {
    let top = -1
    for (let dy = -4; dy <= 4; dy++) top = Math.max(top, similarity(shot.half, now.half, HW, HH, dx, dy, 1))
    scores.push(top)
    if (top > scores[best + R]!) best = dx
  }
  const top = scores[best + R]!
  let second = -1
  for (let dx = -R; dx <= R; dx++) if (Math.abs(dx - best) > 1) second = Math.max(second, scores[dx + R]!)
  if (top < 0.6 || second > top * 0.85) return null
  return between(shot, now, best * 2, 1, 4).x / TW
}

/** Запоминает, что снято столько фото: новое встаёт на текущее место, лишние убираются. */
export function syncShots(t: Tracker, count: number) {
  'worklet'
  while (t.shots.length > count) t.shots.pop()
  while (t.shots.length < count && t.last) t.shots.push({ thumb: t.last, pos: t.pos })
}

export function track(t: Tracker, thumb: Thumb, time: number): Track {
  'worklet'
  if (!t.last) {
    t.last = thumb
    t.lastT = time
    return { pos: t.pos, speed: 0, lost: false, unsure: false }
  }
  const dt = Math.max(1, time - t.lastT)
  const shot = t.shots.length ? t.shots[t.shots.length - 1]! : null
  let pos = t.pos
  let unsure = false
  // экран сворачивали или камера вставала: за это время телефон могли унести
  if (shot && dt > 700) t.lost = true
  if (!t.lost) {
    const guess = (t.speed * dt) / 1000
    const near = Math.max(-8, Math.min(8, guess * TW))
    // сначала рядом с ожидаемым местом: за один кадр далеко не уйти, а на ряду одинаковых товаров дальний поиск перескочит на соседнюю упаковку
    let m = search(t.last.full, thumb.full, TW, TH, Math.round(near), 0, 2, 2, 1)
    // рядом похоже, но не точно: телефон мог дёрнуться, а рядом оказалась такая же упаковка. Настоящее место похоже сильнее соседних
    if (m.score < SAME) {
      const wide = between(t.last, thumb, 0, 14, 4)
      if (Math.abs(wide.x - m.x) > 1.2) {
        unsure = Math.abs(wide.score - m.score) < 0.05
        if (wide.score > m.score + 0.05) m = wide
      }
      if (m.score < 0.5) unsure = true
    }
    if (m.score > 0.35) {
      pos += m.x / TW
      t.misses = 0
      // уточняем по последнему фото, но далеко от своей оценки не уходим: иначе одинаковые товары собьют на одну упаковку
      if (shot && Math.abs(pos - shot.pos) < 0.7) {
        const r = search(shot.thumb.full, thumb.full, TW, TH, Math.round((pos - shot.pos) * TW), 0, 2, 4, 2)
        const fixed = shot.pos + r.x / TW
        if (r.score > 0.5 && Math.abs(fixed - pos) < 1.9 / TW) pos += (fixed - pos) * 0.5
      }
      t.speed += (((pos - t.pos) * 1000) / dt - t.speed) * Math.min(1, dt / 150)
    } else if (shot) {
      // один-два смазанных кадра переживаем: считаем, что скорость прежняя
      pos += guess
      unsure = true
      t.misses++
      if (t.misses > 2) t.lost = true
    }
  } else if (shot) {
    const x = find(shot.thumb, thumb)
    if (x !== null) {
      pos = shot.pos + x
      t.lost = false
      t.misses = 0
    }
    t.speed = 0
  } else {
    t.lost = false
  }
  t.pos = pos
  t.last = thumb
  t.lastT = time
  return { pos, speed: t.speed, lost: t.lost, unsure }
}

/** Уменьшает яркостную часть кадра до TW×TH, усредняя по 3×3 точки в каждой клетке. */
export function shrink(pixels: Uint8Array, width: number, height: number, bytesPerRow: number, pixelStride: number): Float32Array {
  'worklet'
  const out = new Float32Array(TW * TH)
  // берём из кадра середину с соотношением сторон 3:4
  const w = Math.min(width, (height * TW) / TH)
  const h = Math.min(height, (width * TH) / TW)
  const ox = (width - w) / 2
  const oy = (height - h) / 2
  for (let y = 0; y < TH; y++) {
    const r0 = Math.floor(oy + ((y + 0.17) * h) / TH) * bytesPerRow
    const r1 = Math.floor(oy + ((y + 0.5) * h) / TH) * bytesPerRow
    const r2 = Math.floor(oy + ((y + 0.83) * h) / TH) * bytesPerRow
    for (let x = 0; x < TW; x++) {
      const c0 = Math.floor(ox + ((x + 0.17) * w) / TW) * pixelStride
      const c1 = Math.floor(ox + ((x + 0.5) * w) / TW) * pixelStride
      const c2 = Math.floor(ox + ((x + 0.83) * w) / TW) * pixelStride
      out[y * TW + x] =
        (pixels[r0 + c0]! + pixels[r0 + c1]! + pixels[r0 + c2]! + pixels[r1 + c0]! + pixels[r1 + c1]! + pixels[r1 + c2]! + pixels[r2 + c0]! + pixels[r2 + c1]! + pixels[r2 + c2]!) / 9
    }
  }
  return out
}
