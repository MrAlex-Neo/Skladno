import Constants from 'expo-constants'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'

import { formatDate, formatSize, plural, sizeParts } from '@/shelves/format'
import { canDropSources, dropSources, shelfSize, useShelves } from '@/shelves/store'
import { useAccent } from '@/ui/accent'
import { Button, Fact, Head, IconButton, Line, Rail, Screen, Sheet, Tag } from '@/ui/controls'
import { Logo } from '@/ui/Logo'
import { C, T } from '@/ui/theme'
import { ThemePicker } from '@/ui/ThemePicker'

const updated = Constants.expoConfig?.extra?.updated as number | undefined

/** О приложении: версия и сколько места занимают фото. */
export default function About() {
  const accent = useAccent()
  const router = useRouter()
  const shelves = useShelves()
  const [asking, setAsking] = useState(false)
  const { photo, sources, free } = useMemo(() => {
    const sum = { photo: 0, sources: 0, free: 0 }
    for (const shelf of shelves) {
      const size = shelfSize(shelf)
      sum.photo += size.photo
      sum.sources += size.sources
      if (canDropSources(shelf)) sum.free += size.sources
    }
    return sum
  }, [shelves])
  const total = photo + sources
  const [n, unit] = sizeParts(total)
  const count = shelves.filter((s) => s.status === 'saved').length

  const clear = () => {
    setAsking(false)
    try {
      dropSources()
    } catch (e) {
      console.warn(e)
      Alert.alert('Удалились не все исходники', 'Попробуйте ещё раз.')
    }
  }

  return (
    <Screen
      head={
        <Head title="О приложении">
          <IconButton label="Закрыть" icon="close" onPress={() => router.back()} />
        </Head>
      }
    >
      <Rail />
      <Tag style={s.tag}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingBottom: 8 }}>
          <Logo size={64} />
          <View style={{ flex: 1 }}>
            <Text style={T.title}>Skladno</Text>
            <Text style={[T.body, { color: C.grey }]}>Снимает полку одним фото</Text>
          </View>
        </View>
        <Fact name="Версия" value={Constants.expoConfig?.version ?? ''} />
        {updated && <Fact name="Обновлено" value={formatDate(updated)} />}
      </Tag>
      <Rail />
      <Tag style={[s.tag, { paddingBottom: 12 }]}>
        <ThemePicker />
      </Tag>
      <Rail />
      <Tag top={C.ink} style={s.tag}>
        <View accessible accessibilityLabel={`Занято на телефоне ${formatSize(total)}`} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
          <Text style={[T.number, { fontSize: 60, lineHeight: 78 }]}>{n}</Text>
          <Text style={[T.label, { fontSize: 17 }]}>{`${unit} занято на телефоне`}</Text>
        </View>
        {total > 0 && (
          <View style={s.bar}>
            <View style={{ flex: photo, backgroundColor: C.ink }} />
            <View style={{ flex: sources, backgroundColor: accent }} />
          </View>
        )}
        <Fact name={`Панорамы, ${count} ${plural(count, ['штука', 'штуки', 'штук'])}`} value={formatSize(photo)} />
        <Fact name="Исходники" value={sources ? formatSize(sources) : 'Нет'} />
        {sources > free && <Text style={[T.small, { paddingBottom: 4 }]}>{`Из них ${formatSize(sources - free)} нужны полкам, которые ещё не собраны или не сохранены`}</Text>}
        <Button label={free ? `Удалить исходники, ${formatSize(free)}` : 'Удалять нечего'} icon="bin" tone="delete" disabled={!free} onPress={() => setAsking(true)} style={{ marginTop: 10, marginBottom: 8 }} />
      </Tag>
      <Rail />
      <View style={{ paddingHorizontal: 12 }}>
        <Line title="Как снимать полку" text="Три шага, меньше минуты" onPress={() => router.push('/how')} />
      </View>
      <Sheet open={asking} title="Удалить исходники?" text={`Освободится ${formatSize(free)}. Панорамы останутся, но переснять в них отдельное место уже не получится.`} onClose={() => setAsking(false)}>
        <Button label="Удалить исходники" icon="bin" tone="delete" onPress={clear} />
        <Button label="Оставить" tone="white" onPress={() => setAsking(false)} />
      </Sheet>
    </Screen>
  )
}

const s = StyleSheet.create({
  tag: { marginHorizontal: 12, marginBottom: 20, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
  bar: { height: 14, flexDirection: 'row', marginTop: 2, marginBottom: 12 },
})
