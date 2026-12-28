import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { Alert, Text, View } from 'react-native'

import { formatDay, formatSize, plural, shelfCount, sizeParts } from '@/shelves/format'
import { mainPhoto } from '@/shelves/photos'
import { folders } from '@/shelves/points'
import { deleteShelves, shelfSize, usePoints, useShelves } from '@/shelves/store'
import { useAccent } from '@/ui/accent'
import { Button, Head, Line, MenuButton, NavBar, Note, Rail, Screen, Sheet } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { T } from '@/ui/theme'

/** Галерея: папки торговых точек. */
export default function Gallery() {
  const accent = useAccent()
  const router = useRouter()
  const all = useShelves()
  const points = usePoints()
  const list = folders(points, all)
  const sizes = useMemo(() => new Map(all.map((s) => [s.id, shelfSize(s)])), [all])
  const total = [...sizes.values()].reduce((n, x) => n + x.photo + x.sources, 0)
  const unsaved = all.filter((s) => s.status !== 'saved' && mainPhoto(s)).length
  const saved = all.length - all.filter((s) => s.status !== 'saved').length
  const [asking, setAsking] = useState(false)
  const now = Date.now()

  const clear = () => {
    setAsking(false)
    try {
      deleteShelves(all.map((s) => s.id))
    } catch (e) {
      console.warn(e)
      Alert.alert('Удалились не все фото', 'Попробуйте ещё раз.')
    }
  }

  return (
    <Screen
      head={
        <Head title="Галерея" onBack={() => router.dismissTo('/')}>
          <MenuButton />
        </Head>
      }
      foot={all.length > 0 && <Button label="Удалить все фото" icon="bin" tone="danger" onPress={() => setAsking(true)} />}
      nav={<NavBar active="/gallery" />}
    >
      <Rail />
      {!list.length ? (
        <Note title="Полок пока нет" text="Здесь появятся сохранённые полки.">
          <Button label="Снять полку" icon="camera" onPress={() => router.push('/where')} style={{ marginTop: 12 }} />
        </Note>
      ) : (
        <View style={{ paddingHorizontal: 12, gap: 14 }}>
          {list.map((p) => {
            const [n, unit] = sizeParts(p.shelves.reduce((sum, s) => sum + (sizes.get(s.id)?.photo ?? 0), 0))
            return (
              <Line
                key={p.id}
                title={p.name}
                text={p.shelves[0] ? `${shelfCount(p.shelves.length)}, ${formatDay(p.shelves[0].createdAt, now).toLowerCase()}` : 'Пока пусто'}
                icon={<Icon name="folder" size={30} color={accent} />}
                right={p.shelves.length ? <Text style={T.unit}>{n} <Text style={{ fontSize: 15 }}>{unit}</Text></Text> : undefined}
                onPress={() => router.push(`/folder/${p.id}`)}
              />
            )
          })}
          <Line title="Новая ТТ" text="Создать папку" icon={<Icon name="folder" size={30} color={accent} />} right={<Icon name="plus" size={26} color={accent} />} top={accent} onPress={() => router.push({ pathname: '/point', params: { from: 'gallery' } })} />
        </View>
      )}
      <Sheet
        open={asking}
        title="Удалить все фото?"
        text={`Будет удалено: ${saved} ${plural(saved, ['панорама', 'панорамы', 'панорам'])}${unsaved ? `, ещё ${unsaved} ${plural(unsaved, ['несохранённая', 'несохранённые', 'несохранённых'])}` : ''} и все исходники. Освободится ${formatSize(total)}. Вернуть их не получится. Папки ТТ останутся.`}
        onClose={() => setAsking(false)}
      >
        <Button label="Удалить всё" icon="bin" tone="delete" onPress={clear} />
        <Button label="Оставить" tone="white" onPress={() => setAsking(false)} />
      </Sheet>
    </Screen>
  )
}
