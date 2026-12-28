import { File, Paths } from 'expo-file-system'

import type { ShootMode } from '@/shelves/types'

const file = () => new File(Paths.document, 'settings.json')

/** Последний выбранный способ съёмки. */
export function loadMode(): ShootMode {
  try {
    const f = file()
    if (f.exists && JSON.parse(f.textSync()).mode === 'walk') return 'walk'
  } catch {}
  return 'turn'
}

export function saveMode(mode: ShootMode) {
  try {
    file().writeSync(JSON.stringify({ mode }))
  } catch (e) {
    console.warn(e)
  }
}
