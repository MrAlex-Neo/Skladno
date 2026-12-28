import { StyleSheet, Text, TextInput, View } from 'react-native'

import { useAccent } from './accent'
import { C, T } from './theme'

/** Поле для названия полки или ТТ. Пока пустое, рамка цветная, при ошибке красная. */
export function Field({ label, value, onChange, onDone, placeholder, error, autoFocus }: {
  label: string
  value: string
  onChange: (text: string) => void
  onDone?: () => void
  placeholder: string
  error?: string
  autoFocus?: boolean
}) {
  const accent = useAccent()
  return (
    <View style={{ gap: 8 }}>
      <Text style={T.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoFocus={autoFocus}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onDone}
        placeholder={placeholder}
        placeholderTextColor={C.grey}
        maxLength={60}
        returnKeyType="done"
        style={[s.input, { borderColor: error ? C.red : value.trim() ? C.ink : accent }]}
      />
      {error && <Text accessibilityLiveRegion="polite" style={[T.label, { color: C.red }]}>{error}</Text>}
    </View>
  )
}

const s = StyleSheet.create({
  input: { height: 58, borderWidth: 2, borderRadius: 6, paddingHorizontal: 16, backgroundColor: C.white, color: C.ink, fontFamily: T.strong.fontFamily, fontSize: 20 },
})
