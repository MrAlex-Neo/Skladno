import { useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { loadMode, saveMode } from '@/capture/mode'
import type { ShootMode } from '@/shelves/types'
import { useAccent } from '@/ui/accent'
import { Button, Head, Rail, Screen, Tag } from '@/ui/controls'
import { ModeSwitch } from '@/ui/ModeSwitch'
import { C, T } from '@/ui/theme'

const STEPS: Record<ShootMode, [string, string][]> = {
  turn: [
    ['Встаньте напротив полки', 'Наведите телефон на её левый край. Дальше стойте на месте'],
    ['Сделайте первое фото', 'Нажмите красную кнопку'],
    ['Поворачивайтесь вправо', 'Окно заполнилось: замрите, телефон снимет сам'],
  ],
  walk: [
    ['Встаньте у левого края', 'Полка должна входить в кадр по высоте'],
    ['Сделайте первое фото', 'Нажмите красную кнопку'],
    ['Шагайте вправо', 'Телефон держите прямо на полку. Окно заполнилось: замрите, телефон снимет сам'],
  ],
}

/** У каждого способа съёмки свои шаги. */
export default function How() {
  const accent = useAccent()
  const router = useRouter()
  const [mode, setMode] = useState(loadMode)
  const start = () => {
    saveMode(mode)
    router.push('/where')
  }
  return (
    <Screen head={<Head title="Как снимать" onBack={() => router.back()} />} foot={<Button label="Попробовать" icon="camera" onPress={start} />}>
      <View style={{ paddingBottom: 16 }}>
        <ModeSwitch mode={mode} onChange={setMode} />
      </View>
      {STEPS[mode].map(([title, text], i) => (
        <View key={title}>
          <Rail />
          <Tag top={C.ink} style={s.step}>
            <Text style={[T.number, { fontSize: 52, lineHeight: 68, color: accent, width: 34 }]}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={T.strong}>{title}</Text>
              <Text style={[T.medium, { fontFamily: T.body.fontFamily, color: C.grey }]}>{text}</Text>
            </View>
          </Tag>
        </View>
      ))}
    </Screen>
  )
}

const s = StyleSheet.create({
  step: { flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 12, marginBottom: 16, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10 },
})
