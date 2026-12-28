import assert from 'node:assert/strict'
import { test } from 'vitest'

import { formatDay, formatSize, plural, recentNames, shelfCount } from './format.ts'
import { parsePoints, parseShelf } from './parse.ts'
import { alreadyBridged, assembled, doubtfulPair, placePhoto, problem } from './photos.ts'
import { assignPoints, folders, samePoint } from './points.ts'
import type { Shelf } from './types.ts'

test('склонения', () => {
  assert.deepEqual([1, 2, 5, 11, 12, 21, 22, 111, 0].map(shelfCount), ['1 полка', '2 полки', '5 полок', '11 полок', '12 полок', '21 полка', '22 полки', '111 полок', '0 полок'])
  assert.equal(plural(14, ['а', 'б', 'в']), 'в')
})
test('дни', () => {
  const now = new Date(2026, 11, 25, 0, 30).getTime()
  assert.equal(formatDay(new Date(2026, 11, 25, 0, 1).getTime(), now), 'Сегодня')
  assert.equal(formatDay(new Date(2026, 11, 24, 23, 59).getTime(), now), 'Вчера')
  assert.equal(formatDay(new Date(2026, 10, 3).getTime(), now), '3 ноября')
  assert.equal(formatDay(new Date(2025, 10, 3).getTime(), now), '3 ноября 2025')
})
test('повреждённое описание полки не роняет галерею', () => {
  assert.equal(parseShelf('{"id":"a"'), null)
  assert.equal(parseShelf('null'), null)
  const s = parseShelf('{"id":"a","createdAt":1,"photos":[{"file":"1.jpg","width":3,"height":4},{"file":5}]}')
  assert.equal(s?.photos.length, 1)
  assert.equal(s?.status, 'draft')
})
test('снимок в разрыве встаёт между соседями и сбрасывает известные сдвиги', () => {
  const shot = (file: string, shift?: number) => ({ file, width: 3, height: 4, takenAt: 1, shift })
  const photos = [shot('1'), shot('2', 0.4), shot('3', 0.5), shot('4', 0.45)]
  const next = placePhoto(photos, shot('x', 0.9), 2)
  assert.deepEqual(next.map((p) => p.file), ['1', '2', 'x', '3', '4'])
  assert.deepEqual(next.map((p) => p.shift), [undefined, 0.4, undefined, undefined, 0.45])
  assert.deepEqual([1, 2, 3, 4].map((left) => alreadyBridged(next, left)), [false, true, true, false])
  assert.equal(placePhoto(photos, shot('5', 0.4)).at(-1)?.shift, 0.4)
})
const make = (id: string, more: Partial<Shelf> = {}): Shelf => ({ id, name: id, createdAt: 1, status: 'saved', photos: [], ...more })
test('полки без ТТ попадают в одну папку, остальные не трогаем', () => {
  const points = [{ id: 'p', name: 'Рынок', createdAt: 5 }]
  const r = assignPoints(points, [make('a', { point: 'p' }), make('b', { createdAt: 3 }), make('c', { point: 'нет такой' })])
  assert.deepEqual(r.shelves.map((s) => s.point), ['p', 'none', 'none'])
  assert.deepEqual(r.points.map((p) => p.name), ['Рынок', 'Без ТТ'])
  assert.deepEqual(r.moved.map((s) => s.id), ['b', 'c'])
  assert.equal(assignPoints(r.points, r.shelves).moved.length, 0)
  assert.equal(assignPoints(r.points, [make('d')]).points.length, 2)
})
test('одинаковые названия ТТ', () => {
  const points = [{ id: '1', name: 'Орлёнок на Навои', createdAt: 1 }]
  assert.equal(samePoint(points, '  орленок  на навои ')?.id, '1')
  assert.equal(samePoint(points, 'Орлёнок на Навои', '1'), undefined)
  assert.equal(samePoint(points, 'Орлёнок'), undefined)
})
test('папки: первой та, где снимали последней, несохранённые не считаем', () => {
  const list = folders([{ id: 'b', name: 'B', createdAt: 2 }, { id: 'a', name: 'A', createdAt: 1 }], [make('1', { point: 'a', createdAt: 9 }), make('2', { point: 'a', status: 'review' }), make('3', { point: 'b', createdAt: 4 })])
  assert.deepEqual(list.map((f) => [f.name, f.shelves.length, f.usedAt]), [['A', 1, 9], ['B', 1, 4]])
})
test('повреждённый список ТТ', () => {
  assert.deepEqual(parsePoints('{'), [])
  assert.deepEqual(parsePoints('[{"id":1},{"id":"a","name":"A","createdAt":1}]').map((p) => p.id), ['a'])
})
test('что мешает полке быть готовой', () => {
  const pano = { file: 'p.jpg', width: 9, height: 3 }
  const p = (more = {}) => ({ file: 'a', width: 3, height: 4, takenAt: 1, ...more })
  assert.equal(problem(make('a', { status: 'draft', photos: [p()] }), false), 'Съёмка не закончена')
  assert.equal(problem(make('a', { status: 'review', photos: [p()] }), false), 'Не сохранена, впишите название')
  assert.equal(problem(make('a', { photos: [p(), p()] }), false), 'Фото не собрано')
  assert.equal(problem(make('a', { photos: [p(), p()] }), true), 'Собирается')
  assert.match(problem(make('a', { pano, mode: 'walk', photos: [p(), p({ rushed: true })] }), false)!, /1.и.2/)
  // исходники удалены: полка остаётся готовой
  assert.equal(problem(make('a', { pano, mode: 'walk' }), false), null)
  assert.equal(assembled(make('a', { pano, mode: 'walk' })), true)
  assert.equal(parseShelf(JSON.stringify(make('a', { pano, status: 'review', point: 'x' })))?.status, 'review')
})
test('размер файлов', () => {
  assert.deepEqual([0, 20_000, 1_400_000, 4_000_000, 38_400_000, 1_250_000_000].map((n) => formatSize(n).replace('\u00a0', ' ')), ['0 МБ', '0,1 МБ', '1,4 МБ', '4 МБ', '38 МБ', '1,3 ГБ'])
})
test('недавние названия без повторов и пустых', () => {
  const list = ['', 'Соки', 'Вода', 'Соки', 'Полка без названия', 'Чай'].map((name, i) => ({ id: String(i), name }))
  assert.deepEqual(recentNames(list, '2'), ['Соки', 'Чай'])
})
test('далёкие снимки вдоль полки просим проверить', () => {
  const p = (shift?: number, more = {}) => ({ file: 'a', width: 3, height: 4, takenAt: 1, shift, ...more })
  assert.equal(doubtfulPair([p(), p(0.4), p(0.6)], 'walk'), undefined)
  assert.equal(doubtfulPair([p(), p(0.4), p(0.9)], 'walk'), 2)
  assert.equal(doubtfulPair([p(), p(), p(0.4)], 'walk'), 1)
  assert.equal(doubtfulPair([p(), p(undefined, { checked: true })], 'walk'), undefined)
  assert.equal(doubtfulPair([p(), p(undefined, { bridge: true }), p()], 'walk'), undefined)
  assert.equal(doubtfulPair([p(), p(0.4, { rushed: true })], 'walk'), 1)
  assert.equal(doubtfulPair([p(), p()], 'turn'), undefined)
  assert.equal(doubtfulPair([p(), p()]), undefined)
})
