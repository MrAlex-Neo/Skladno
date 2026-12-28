import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { SectionList, StyleSheet, Text, View } from 'react-native'

import { formatMoment, shelfName } from '@/shelves/format'
import { assembled } from '@/shelves/photos'
import { folders } from '@/shelves/points'
import { usePoints, useShelves } from '@/shelves/store'
import { useAccent } from '@/ui/accent'
import { Button, Head, Line, MenuButton, NavBar, Note, Rail, Screen } from '@/ui/controls'
import { C, T } from '@/ui/theme'

/** Выбор полки для распознавания. Самого распознавания пока нет. */
export default function Pick() {
  const accent = useAccent()
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id?: string }>()
  // только собранные: на полке с разрывом часть товаров не посчитается
  const sections = folders(usePoints(), useShelves())
    .map((p) => ({ title: p.name, key: p.id, data: p.shelves.filter(assembled) }))
    .filter((p) => p.data.length > 0)
  // открытую полку показываем первой, чтобы её не искать
  const mine = sections.findIndex((x) => x.data.some((s) => s.id === id))
  if (mine >= 0) {
    const [first] = sections.splice(mine, 1)
    sections.unshift({ ...first!, data: [...first!.data].sort((a, b) => Number(b.id === id) - Number(a.id === id)) })
  }
  const all = sections.flatMap((x) => x.data)
  const [picked, setPicked] = useState(id)
  const current = all.find((s) => s.id === picked) ?? all[0]
  const now = Date.now()

  return (
    <Screen
      list
      head={
        <Head title="Распознавание" onBack={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))}>
          <MenuButton />
        </Head>
      }
      foot={
        current && (
          <>
            <Text style={[T.small, { color: C.onWall, textAlign: 'center' }]}>Распознавание появится в следующих версиях</Text>
            <Button label={`Распознать «${shelfName(current)}», скоро`} icon="scan" disabled onPress={() => {}} />
          </>
        )
      }
      nav={<NavBar active="/pick" />}
    >
      <Rail />
      <SectionList
        style={{ flex: 1 }}
        sections={sections}
        extraData={current}
        keyExtractor={(x) => x.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: 12 }}
        ListEmptyComponent={
          <Note title="Собранных полок нет" text="Снимите полку, и её можно будет выбрать здесь.">
            <Button label="Снять полку" icon="camera" onPress={() => router.push('/where')} style={{ marginTop: 12 }} />
          </Note>
        }
        renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={[T.label, s.group]}>{section.title}</Text>}
        renderItem={({ item }) => {
          const on = item.id === current?.id
          return (
            <View style={{ paddingHorizontal: 12, paddingBottom: 10 }}>
              <Line role="radio" checked={on} title={shelfName(item)} text={formatMoment(item.createdAt, now)} icon={<View style={[s.ring, on && { borderWidth: 9, borderColor: accent }]} />} right={null} top={on ? accent : C.ink} onPress={() => setPicked(item.id)} />
            </View>
          )
        }}
      />
    </Screen>
  )
}

const s = StyleSheet.create({
  group: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  ring: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: C.border },
})
