import { useRouter } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'

import { plural, pointCount, shelfCount, shelfName } from '@/shelves/format'
import { problem } from '@/shelves/photos'
import { folders } from '@/shelves/points'
import { usePoints, useShelves } from '@/shelves/store'
import type { Shelf } from '@/shelves/types'
import { useStitching } from '@/shelves/useStitch'
import { useAccent } from '@/ui/accent'
import { Button, Head, Line, MenuButton, NavBar, Note, Rail, Screen, Tag } from '@/ui/controls'
import { Logo } from '@/ui/Logo'
import { C, T } from '@/ui/theme'

/** Главный: сколько снято, где продолжить и что требует внимания. Фото полок видны только в галерее. */
export default function Home() {
  const accent = useAccent()
  const router = useRouter()
  const shelves = useShelves().filter((s) => s.photos.length > 0 || s.pano)
  const points = usePoints()
  const stitching = useStitching()
  const last = folders(points, shelves)[0]
  const saved = shelves.filter((s) => s.status === 'saved').length
  const waiting = shelves.map((shelf) => ({ shelf, text: problem(shelf, stitching.has(shelf.id)) })).filter((x) => x.text)

  const open = (shelf: Shelf) => {
    if (shelf.status === 'draft') router.push({ pathname: '/capture', params: { id: shelf.id } })
    else router.push(`/preview/${shelf.id}`)
  }

  return (
    <Screen
      head={
        <Head title="Skladno" left={<View style={{ marginRight: 8 }}><Logo size={42} /></View>}>
          <MenuButton />
        </Head>
      }
      nav={<NavBar />}
    >
      <Rail />
      {!last ? (
        <>
          <Note title="Снимите первую полку" text="Встаньте у её левого края. Дальше телефон снимает сам.">
            <Button label="Снять полку" icon="camera" onPress={() => router.push('/where')} style={{ marginTop: 12 }} />
          </Note>
          <View style={{ height: 24 }} />
          <Rail />
          <View style={s.side}>
            <Line title="Как снимать полку" text="Три шага, меньше минуты" onPress={() => router.push('/how')} />
          </View>
        </>
      ) : (
        <>
          <View style={s.numbers}>
            <Big n={points.length} text={pointCount(points.length)} top={accent} />
            <Big n={saved} text={`${plural(saved, ['полка снята', 'полки сняты', 'полок снято'])}`} top={C.ink} />
          </View>
          <Rail />
          <View style={s.side}>
            <Tag style={s.last}>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={2} style={T.strong}>{last.name}</Text>
                <Text style={T.small}>{last.shelves.length ? `Последняя ТТ, ${shelfCount(last.shelves.length)}` : 'Последняя ТТ, пока пусто'}</Text>
              </View>
              <Button label="Снять здесь" onPress={() => router.push({ pathname: '/capture', params: { point: last.id } })} style={{ minHeight: 48 }} />
            </Tag>
          </View>
          {waiting.length > 0 && <Rail />}
          <View style={[s.side, { gap: 12 }]}>
            {waiting.map(({ shelf, text }) => (
              <Line
                key={shelf.id}
                title={shelfName(shelf)}
                text={text!}
                alert={!stitching.has(shelf.id)}
                top={stitching.has(shelf.id) ? accent : C.red}
                onPress={() => open(shelf)}
              />
            ))}
          </View>
        </>
      )}
    </Screen>
  )
}

function Big({ n, text, top }: { n: number; text: string; top: string }) {
  return (
    <Tag top={top} style={s.big}>
      <View accessible>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[T.number, { fontSize: 96, lineHeight: 122 }]}>{n}</Text>
        <Text style={T.medium}>{text}</Text>
      </View>
    </Tag>
  )
}

const s = StyleSheet.create({
  side: { paddingHorizontal: 12, paddingBottom: 20 },
  numbers: { flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingBottom: 20 },
  big: { flex: 1, paddingHorizontal: 16, paddingBottom: 12 },
  last: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
})
