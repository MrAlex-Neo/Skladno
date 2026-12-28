import { Pressable, StyleSheet, Text, View } from 'react-native'

import { setTheme, useTheme } from './accent'
import { C, T } from './theme'
import { THEMES } from './themes'

/** Пять образцов цвета. Приложение перекрашивается сразу. */
export function ThemePicker() {
  const theme = useTheme()
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Text style={T.label}>Цвет приложения</Text>
        <Text style={[T.medium, { fontFamily: T.body.fontFamily, color: C.grey }]}>{theme.name}</Text>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Цвет приложения" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {THEMES.map((t) => {
          const on = t.id === theme.id
          return (
            <Pressable key={t.id} accessibilityRole="radio" accessibilityLabel={t.name} accessibilityState={{ checked: on }} onPress={() => setTheme(t)} style={({ pressed }) => [s.swatch, on && { borderColor: C.ink }, pressed && { opacity: 0.7 }]}>
              <View style={[s.fill, { backgroundColor: t.color }]} />
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  swatch: { width: 52, height: 52, padding: 4, borderWidth: 2, borderRadius: 6, borderColor: 'transparent' },
  fill: { flex: 1, borderRadius: 3 },
})
