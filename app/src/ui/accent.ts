import { File, Paths } from 'expo-file-system'
import { useSyncExternalStore } from 'react'

import { parseTheme, THEMES, type Theme } from './themes'

const file = new File(Paths.document, 'theme.json')
const listeners = new Set<() => void>()
let current: Theme | null = null

function read(): Theme {
  if (current) return current
  try {
    current = file.exists ? parseTheme(file.textSync()) : THEMES[0]
  } catch (e) {
    console.warn(e)
    current = THEMES[0]
  }
  return current
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const useTheme = () => useSyncExternalStore(subscribe, read)

/** Цвет приложения. Для ошибок, предупреждений и удаления есть C.red: он одинаков в любой теме. */
export const useAccent = () => useTheme().color

export function setTheme(theme: Theme) {
  current = theme
  listeners.forEach((l) => l())
  try {
    file.writeSync(JSON.stringify({ id: theme.id }))
  } catch (e) {
    // цвет останется до закрытия приложения
    console.warn(e)
  }
}
