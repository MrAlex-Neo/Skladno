import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native'

import { formatMoment, shelfCount, shelfName } from '@/shelves/format'
import { deletePoint, usePoint, useShelves } from '@/shelves/store'
import { Button, Head, IconButton, Note, Rail, Screen, Sheet, Tag } from '@/ui/controls'
import { PhotoStrip } from '@/ui/PhotoStrip'
import { C, T } from '@/ui/theme'

/** Папка ТТ: все её полки за любые дни. */
export default function Folder() {
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const point = usePoint(id)
  const own = useShelves().filter((s) => s.point === id)
  const shelves = own.filter((s) => s.status === 'saved')
  const [asking, setAsking] = useState(false)
  const now = Date.now()
  if (!point) return <View style={{ flex: 1, backgroundColor: C.wall }} />

  const remove = () => {
    setAsking(false)
    try {
      deletePoint(point.id)
      router.back()
    } catch (e) {
      console.warn(e)
      Alert.alert('ТТ не удалилась', 'Попробуйте ещё раз.')
    }
  }

  return (
    <Screen
      list
      head={
        <Head title={point.name} onBack={() => router.back()}>
          <IconButton label="Переименовать ТТ" icon="pen" onPress={() => router.push({ pathname: '/point', params: { id: point.id } })} />
          <IconButton label="Удалить ТТ" icon="bin" color={C.red} onPress={() => setAsking(true)} />
        </Head>
      }
      foot={<Button label="Снять полку в этой ТТ" icon="camera" onPress={() => router.push({ pathname: '/capture', params: { point: point.id } })} />}
    >
      <FlatList
        style={{ flex: 1 }}
        data={shelves}
        keyExtractor={(x) => x.id}
        ListEmptyComponent={
          <>
            <Rail />
            <Note title="В этой ТТ нет полок" text={own.length ? 'Есть несохранённые, они ждут на главном экране.' : 'Папка осталась, в неё можно снимать дальше.'} />
          </>
        }
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" onPress={() => router.push(`/shelf/${item.id}`)} style={({ pressed }) => pressed && { opacity: 0.8 }}>
            <PhotoStrip shelf={item} height={96} />
            <Rail thin />
            <Tag top={C.ink} style={s.caption}>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={T.strong}>{shelfName(item)}</Text>
                <Text style={T.small}>{formatMoment(item.createdAt, now)}</Text>
              </View>
              <Text style={T.small}>Не распознана</Text>
            </Tag>
          </Pressable>
        )}
      />
      <Sheet
        open={asking}
        title="Удалить ТТ?"
        text={own.length ? `Папка «${point.name}» удалится вместе со всем, что внутри: ${shelfCount(own.length)}. Вернуть их не получится.` : `Папка «${point.name}» пустая, удалится только она.`}
        onClose={() => setAsking(false)}
      >
        <Button label={own.length ? `Удалить ТТ и ${shelfCount(own.length).replace('полка', 'полку')}` : 'Удалить ТТ'} icon="bin" tone="delete" onPress={remove} />
        <Button label="Оставить" tone="white" onPress={() => setAsking(false)} />
      </Sheet>
    </Screen>
  )
}

const s = StyleSheet.create({
  caption: { marginHorizontal: 12, marginBottom: 16, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 6, paddingBottom: 10 },
})
