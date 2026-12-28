import { Pressable, StyleSheet, Text, View } from 'react-native'

import type { ShootMode } from '@/shelves/types'
import { Icon } from './Icon'
import { C, T } from './theme'

const MODES: { mode: ShootMode; label: string }[] = [
  { mode: 'turn', label: 'С места' },
  { mode: 'walk', label: 'Вдоль полки' },
]

/** Выбор способа съёмки. */
export function ModeSwitch({ mode, onChange, disabled }: { mode: ShootMode; onChange: (mode: ShootMode) => void; disabled?: boolean }) {
  return (
    <View accessibilityRole="radiogroup" style={s.row}>
      {MODES.map((m) => {
        const on = m.mode === mode
        return (
          <Pressable key={m.mode} accessibilityRole="radio" accessibilityLabel={m.label} accessibilityState={{ checked: on }} disabled={disabled} onPress={() => onChange(m.mode)} style={[s.item, on && { backgroundColor: C.ink }]}>
            <Icon name={m.mode} color={on ? C.white : C.ink} />
            <Text numberOfLines={1} adjustsFontSizeToFit style={[T.label, { flexShrink: 1 }, on && { color: C.white }]}>{m.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, paddingHorizontal: 12 },
  item: { flex: 1, minHeight: 60, borderRadius: 6, backgroundColor: C.white, flexDirection: 'row', gap: 9, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
})
