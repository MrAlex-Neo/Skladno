/** Цвета приложения. На всех хорошо читается белый текст, контраст не меньше 4,5. */
export const THEMES = [
  { id: 'red', name: 'Красный', color: '#D9371E' },
  { id: 'blue', name: 'Синий', color: '#1F5FBF' },
  { id: 'green', name: 'Зелёный', color: '#1E7A46' },
  { id: 'violet', name: 'Фиолетовый', color: '#7A3FB5' },
  { id: 'amber', name: 'Янтарный', color: '#A85B00' },
] as const

export type Theme = (typeof THEMES)[number]

/** Что было записано в файле. Непонятное превращается в обычный красный. */
export function parseTheme(text: string): Theme {
  try {
    const saved: unknown = JSON.parse(text)
    const id = typeof saved === 'object' && saved !== null && 'id' in saved ? saved.id : undefined
    return THEMES.find((t) => t.id === id) ?? THEMES[0]
  } catch {
    return THEMES[0]
  }
}
