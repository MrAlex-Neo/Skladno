import assert from 'node:assert/strict'
import { test } from 'vitest'

import { parseTheme, THEMES } from './themes.ts'

test('выбранный цвет читается из файла', () => {
  for (const t of THEMES) assert.equal(parseTheme(JSON.stringify({ id: t.id })), t)
})

test('испорченный файл даёт красный', () => {
  for (const text of ['', '{', 'null', '[]', '"blue"', '{"id":"pink"}', '{"id":1}']) assert.equal(parseTheme(text), THEMES[0])
})

test('белый текст читается на каждом цвете', () => {
  for (const { id, color } of THEMES) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    const contrast = 1.05 / (0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05)
    assert.ok(contrast >= 4.5, `${id}: ${contrast.toFixed(2)}`)
  }
})
