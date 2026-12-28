import { Image } from 'expo-image'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as Sharing from 'expo-sharing'
import { useMemo, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { formatDate, formatSize, formatTime, photoCount, shelfName } from '@/shelves/format'
import { assembled, mainPhoto } from '@/shelves/photos'
import { cleanName } from '@/shelves/points'
import { deleteShelf, photoUri, renameShelf, shelfSize, usePoint, useShelf } from '@/shelves/store'
import { Button, Fact, IconButton, Note, Rail, Screen, Sheet, Tag } from '@/ui/controls'
import { Field } from '@/ui/Field'
import { C, T } from '@/ui/theme'

/** Панорама: фото, сведения о нём и распознавание. */
export default function ShelfScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { id } = useLocalSearchParams<{ id: string }>()
  const shelf = useShelf(id)
  const point = usePoint(shelf?.point)
  const size = useMemo(() => (shelf ? shelfSize(shelf) : null), [shelf])
  const [name, setName] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)

  const photo = shelf && mainPhoto(shelf)
  if (!shelf || !photo || !size) return <View style={{ flex: 1, backgroundColor: C.wall }} />

  const uri = photoUri(shelf, photo)
  const ready = assembled(shelf)
  const rename = () => {
    if (name === null || !cleanName(name)) return
    renameShelf(shelf.id, name)
    setName(null)
  }
  const share = async () => {
    try {
      await Sharing.shareAsync(uri, { mimeType: 'image/jpeg', dialogTitle: shelfName(shelf) })
    } catch (e) {
      console.warn(e)
      Alert.alert('Не получилось отправить', 'Попробуйте ещё раз.')
    }
  }
  const high = insets.top + 184

  return (
    <Screen
      head={
        <>
          <ScrollView horizontal bounces={false} showsHorizontalScrollIndicator={false} style={{ height: high, flexGrow: 0, backgroundColor: C.ink }} contentContainerStyle={{ minWidth: width, justifyContent: 'center' }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Открыть фото целиком" onPress={() => router.push(`/photo/${shelf.id}`)}>
              <Image source={uri} contentFit="cover" style={{ width: (high * photo.width) / photo.height, height: high }} />
            </Pressable>
          </ScrollView>
          <View pointerEvents="box-none" style={[s.top, { top: insets.top + 6 }]}>
            <IconButton label="Назад" icon="back" solid onPress={() => router.back()} />
            <IconButton label="Отправить фото" icon="share" solid onPress={share} />
          </View>
          <Rail />
        </>
      }
      foot={
        <>
          {ready ? (
            <Button label="Распознать товары" icon="scan" onPress={() => router.push({ pathname: '/pick', params: { id: shelf.id } })} />
          ) : (
            <Button label="Собрать фото" icon="undo" onPress={() => router.push(`/preview/${shelf.id}`)} />
          )}
          <Button label="Удалить" icon="bin" tone="danger" onPress={() => setAsking(true)} />
        </>
      }
    >
      <Tag top={C.ink} style={s.facts}>
        {name === null ? (
          <View style={s.name}>
            <Text accessibilityRole="header" numberOfLines={2} style={[T.head, { flex: 1 }]}>{shelfName(shelf)}</Text>
            <IconButton label="Изменить название" icon="pen" onPress={() => setName(shelf.name)} />
          </View>
        ) : (
          <View style={{ paddingVertical: 8, gap: 10 }}>
            <Field autoFocus label="Название полки" value={name} onChange={setName} onDone={rename} placeholder="Например, Соки" />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button label="Отмена" tone="white" onPress={() => setName(null)} style={{ flex: 1, minHeight: 48, backgroundColor: C.soft }} />
              <Button label="Готово" tone="ink" disabled={!cleanName(name)} onPress={rename} style={{ flex: 1, minHeight: 48 }} />
            </View>
          </View>
        )}
        {point && <Fact name="ТТ" value={point.name} />}
        <Fact name="Дата съёмки" value={`${formatDate(shelf.createdAt)}, ${formatTime(shelf.createdAt)}`} />
        <Fact name="Размер" value={`${photo.width} × ${photo.height} пикселей`} />
        <Fact name="Файл" value={formatSize(size.photo)} />
        {shelf.pano && <Fact name="Исходники" value={shelf.photos.length ? `${photoCount(shelf.photos.length)}, ${formatSize(size.sources)}` : 'Удалены'} />}
      </Tag>
      <Rail />
      <Note top={C.ink}>
        <Text style={T.strong}>{ready ? 'Не распознана' : 'Фото не собрано'}</Text>
        <Text style={[T.body, { color: C.grey }]}>{ready ? 'Товары на этой полке ещё не считали' : 'Пока полка не собрана, товары на ней не посчитать'}</Text>
      </Note>
      <Sheet open={asking} title="Удалить полку?" text={`«${shelfName(shelf)}»${point ? ` из ТТ «${point.name}»` : ''} удалится вместе с исходниками. Вернуть её не получится.`} onClose={() => setAsking(false)}>
        <Button label="Удалить" icon="bin" tone="delete" onPress={() => { setAsking(false); router.back(); deleteShelf(shelf.id) }} />
        <Button label="Оставить" tone="white" onPress={() => setAsking(false)} />
      </Sheet>
    </Screen>
  )
}

const s = StyleSheet.create({
  top: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between' },
  facts: { marginHorizontal: 12, marginBottom: 18, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56 },
})
