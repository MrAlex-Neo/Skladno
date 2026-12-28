import assert from 'node:assert/strict'
import { test } from 'vitest'

import { makeThumb, newTracker, syncShots, TH, track, TW } from './track.ts'

/** Кусок бесконечной «полки» со случайными пятнами, начиная с x. */
const noise = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return (v - Math.floor(v)) * 200
}
function view(at: number, y0 = 0): Float32Array {
  const out = new Float32Array(TW * TH)
  for (let y = 0; y < TH; y++)
    for (let x = 0; x < TW; x++) {
      const px = (x + at) / 5
      const i = Math.floor(px)
      const k = px - i
      const j = Math.floor((y + y0) / 5)
      out[y * TW + x] = noise(i, j) * (1 - k) + noise(i + 1, j) * k
    }
  return out
}

test('сдвиг складывается и сверяется с последним фото', () => {
  const t = newTracker()
  track(t, makeThumb(view(0)), 0)
  syncShots(t, 1)
  let r = { pos: 0, speed: 0, lost: false, unsure: false }
  for (let i = 1; i <= 20; i++) r = track(t, makeThumb(view(i * 1.7)), i * 66)
  assert.ok(Math.abs(r.pos - 34 / TW) < 0.015, String(r.pos))
  assert.equal(r.lost, false)
  assert.ok(r.speed > 0.2)
})
test('камеру закрыли рукой и вернули к прошлому фото', () => {
  const t = newTracker()
  track(t, makeThumb(view(0)), 0)
  syncShots(t, 1)
  let r = { pos: 0, speed: 0, lost: false, unsure: false }
  for (let i = 1; i <= 5; i++) r = track(t, makeThumb(new Float32Array(TW * TH).fill(10)), i * 66)
  assert.equal(r.lost, true)
  r = track(t, makeThumb(view(14)), 500)
  assert.equal(r.lost, false)
  assert.ok(Math.abs(r.pos - 14 / TW) < 0.02, String(r.pos))
})
test('лишнее фото убирается', () => {
  const t = newTracker()
  track(t, makeThumb(view(0)), 0)
  syncShots(t, 2)
  syncShots(t, 1)
  assert.equal(t.shots.length, 1)
})
test('рывок вдоль одинаковых товаров не принимается за стоящий телефон', () => {
  // упаковки повторяются каждые 5 точек, а ценники под ними разные
  const goods = (at: number) => view(at).map((v, i) => (Math.floor(i / TW) % 24 < 18 ? 100 + 90 * Math.sin((((i % TW) + at) * 2 * Math.PI) / 5) : v))
  const t = newTracker()
  track(t, makeThumb(goods(0)), 0)
  syncShots(t, 1)
  let r = { pos: 0, speed: 0, lost: false, unsure: false }
  let unsure = false
  for (let i = 1; i <= 8; i++) {
    r = track(t, makeThumb(goods(i * 5)), i * 100)
    unsure ||= r.unsure
  }
  assert.ok(unsure || Math.abs(r.pos - 40 / TW) < 0.03, String(r.pos))
})
