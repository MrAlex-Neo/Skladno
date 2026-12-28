import { Image } from 'expo-image'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'

import { formatMoment, recentNames, shelfCount, shelfName } from '@/shelves/format'
import { alreadyBridged, doubtfulPair, mainPhoto } from '@/shelves/photos'
import { cleanName, folders } from '@/shelves/points'
import { confirmPair, deleteShelf, keepPhotos, photoUri, saveShelf, setStatus, usePoint, useShelf, useShelves } from '@/shelves/store'
import type { Shelf } from '@/shelves/types'
import { useStitch } from '@/shelves/useStitch'
import { useAccent } from '@/ui/accent'
import { Button, Line, Pair, Rail, Screen, Sheet, Tag, Title } from '@/ui/controls'
import { Field } from '@/ui/Field'
import { Icon } from '@/ui/Icon'
import { PhotoStrip } from '@/ui/PhotoStrip'
import { C, T } from '@/ui/theme'

const SKIP_AFTER_MS = 10_000

/** После съёмки: видно, что получилось, и человек решает, сохранять ли. */
export default function Preview() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const shelf = useShelf(id)
  const [saved, setSaved] = useState(false)
  if (!shelf || !mainPhoto(shelf)) return <View style={{ flex: 1, backgroundColor: C.wall }} />
  return saved ? <Saved shelf={shelf} /> : <Result shelf={shelf} onSaved={() => setSaved(true)} />
}

type Ask = 'drop' | 'again' | 'redo' | null

function Result({ shelf, onSaved }: { shelf: Shelf; onSaved: () => void }) {
  const accent = useAccent()
  const router = useRouter()
  const { state, retry } = useStitch(shelf)
  const [ask, setAsk] = useState<Ask>(null)
  const count = shelf.photos.length
  const point = usePoint(shelf.point)

  const home = () => router.dismissTo('/')
  const shoot = (params: { id?: string; gap?: string; point?: string }) => router.replace({ pathname: '/capture', params })
  const more = () => {
    setStatus(shelf.id, 'draft')
    shoot({ id: shelf.id })
  }
  const drop = (then: () => void) => () => {
    setAsk(null)
    then()
    deleteShelf(shelf.id)
  }
  const cancel = <Button label="Оставить" tone="white" onPress={() => setAsk(null)} />
  const dropSheet = (
    <Sheet open={ask === 'drop'} title="Удалить эту полку?" text={`Фото и все снимки (${count}) удалятся с телефона. Вернуть их не получится.`} onClose={() => setAsk(null)}>
      <Button label="Удалить" icon="bin" tone="delete" onPress={drop(home)} />
      {cancel}
    </Sheet>
  )
  const dropButton = <Button label="Не сохранять" icon="bin" tone="danger" onPress={() => setAsk('drop')} style={{ flex: 1 }} />

  if (state.kind === 'busy') {
    return (
      <Screen head={<Title title="Собираю одно фото" text="Обычно это несколько секунд" />} foot={<Skip onNext={() => shoot({ point: shelf.point })} />}>
        <PhotoStrip shelf={shelf} height={172} />
        <Rail />
        <Tag style={s.busy}>
          <ActivityIndicator size="large" color={accent} />
          <Text style={[T.body, { flex: 1 }]}>Не уходите от полки: если найдётся разрыв, его можно переснять сразу</Text>
        </Tag>
      </Screen>
    )
  }

  if (state.kind === 'error') {
    const { gap } = state
    // второй раз вставлять снимок в то же место бесполезно: снимаем оттуда заново
    const redo = gap !== undefined && alreadyBridged(shelf.photos, gap)
    return (
      <Screen
        head={<Title title={gap ? `Разрыв между ${gap}\u00a0и\u00a0${gap + 1}\u00a0фото` : 'Фото не собралось'} />}
        foot={
          <>
            {gap ? (
              <Button label={redo ? 'Снять заново отсюда' : 'Переснять это место'} icon="camera" onPress={redo ? () => setAsk('redo') : () => shoot({ id: shelf.id, gap: String(gap) })} />
            ) : (
              <Button label="Попробовать ещё раз" icon="undo" onPress={retry} />
            )}
            <Pair>
              <Button label="Закончить позже" tone="white" onPress={home} style={{ flex: 1 }} />
              {dropButton}
            </Pair>
          </>
        }
      >
        {gap ? (
          <View style={s.gap}>
            <Image source={photoUri(shelf, shelf.photos[gap - 1]!)} accessibilityLabel={`Фото ${gap}`} contentFit="cover" style={s.piece} />
            <Text style={[T.number, { fontSize: 60, lineHeight: 78, color: C.red, width: 64, textAlign: 'center' }]}>!</Text>
            <Image source={photoUri(shelf, shelf.photos[gap]!)} accessibilityLabel={`Фото ${gap + 1}`} contentFit="cover" style={s.piece} />
          </View>
        ) : (
          <PhotoStrip shelf={shelf} height={200} />
        )}
        <Rail />
        <Tag top={C.red} style={s.words}>
          <Text style={T.body}>{!gap ? state.text : redo ? 'Ещё один снимок не помог. Надёжнее снять полку заново с этого места.' : 'Вернитесь к этому месту и сделайте один снимок между ними. Остальные фото останутся.'}</Text>
        </Tag>
        {dropSheet}
        <Sheet open={ask === 'redo'} title={`Снять заново после ${gap}\u00a0фото?`} text={`Фото с ${(gap ?? 0) + 1} по ${count} удалятся, и вы продолжите с этого места.`} onClose={() => setAsk(null)}>
          <Button label="Снять заново" icon="camera" onPress={() => { setAsk(null); keepPhotos(shelf.id, gap!); more() }} />
          {cancel}
        </Sheet>
      </Screen>
    )
  }

  const doubt = shelf.pano && doubtfulPair(shelf.photos, shelf.mode)
  if (doubt) {
    return (
      <Screen
        head={<Title title={`Проверьте место между ${doubt}\u00a0и\u00a0${doubt + 1}\u00a0фото`} />}
        foot={
          <>
            <Button label="Переснять это место" icon="camera" onPress={() => shoot({ id: shelf.id, gap: String(doubt) })} />
            <Button label="Всё верно" icon="check" tone="white" onPress={() => confirmPair(shelf.id, doubt)} />
          </>
        }
      >
        <Whole shelf={shelf} />
        <Tag top={C.red} style={s.words}>
          <Text style={T.body}>Телефон двигался слишком быстро или ушёл далеко. Здесь могла пропасть часть полки.</Text>
        </Tag>
      </Screen>
    )
  }

  return (
    <SaveForm shelf={shelf} about={`${point ? `ТТ: ${point.name}. ` : ''}${shelf.pano ? `Собрано из ${count} фото` : 'Одно фото'}`} onSaved={onSaved} onAgain={() => setAsk('again')} dropButton={dropButton}>
      {dropSheet}
      <Sheet open={ask === 'again'} title="Переснять полку?" text={`Можно продолжить с последнего снимка или начать заново. Если начать заново, снимки (${count}) удалятся.`} onClose={() => setAsk(null)}>
        <Button label="Продолжить съёмку" icon="camera" tone="ink" onPress={() => { setAsk(null); more() }} />
        <Pair>
          <Button label="Начать заново" tone="danger" onPress={drop(() => shoot({ point: shelf.point }))} style={{ flex: 1 }} />
          <Button label="Отмена" tone="white" onPress={() => setAsk(null)} style={{ flex: 1 }} />
        </Pair>
      </Sheet>
    </SaveForm>
  )
}

/** Обычно ждать стоит: о разрыве лучше узнать у полки. Но длинная полка не должна задерживать. */
function Skip({ onNext }: { onNext: () => void }) {
  const [long, setLong] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setLong(true), SKIP_AFTER_MS)
    return () => clearTimeout(t)
  }, [])
  if (!long) return null
  return (
    <>
      <Text style={s.hint}>Полка подождёт на главном: там её можно проверить и сохранить</Text>
      <Button label="Не ждать, снимать дальше" icon="camera" tone="white" onPress={onNext} />
    </>
  )
}

/** Вся полка на одном фото. Нажатие открывает его крупно. */
function Whole({ shelf }: { shelf: Shelf }) {
  const router = useRouter()
  const { width, height } = useWindowDimensions()
  const photo = mainPhoto(shelf)!
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Открыть фото целиком" onPress={() => router.push(`/photo/${shelf.id}`)}>
        <Image source={photoUri(shelf, photo)} contentFit="contain" transition={250} style={{ width, height: Math.min((width * photo.height) / photo.width, height * 0.32), backgroundColor: C.off }} />
      </Pressable>
      <Rail />
    </>
  )
}

/** Без названия полка не сохраняется. */
function SaveForm({ shelf, about, onSaved, onAgain, dropButton, children }: { shelf: Shelf; about: string; onSaved: () => void; onAgain: () => void; dropButton: ReactNode; children: ReactNode }) {
  const [name, setName] = useState(shelf.name)
  const names = recentNames(useShelves(), shelf.id)
  const ready = !!cleanName(name)
  const save = () => {
    try {
      if (saveShelf(shelf.id, name)) onSaved()
    } catch (e) {
      console.warn(e)
      Alert.alert('Полка не сохранилась', 'Проверьте, хватает ли места на телефоне, и попробуйте ещё раз.')
    }
  }
  return (
    <Screen
      head={<Title title="Сохранить полку?" text={about} />}
      foot={
        <>
          {!ready && <Text style={s.hint}>Без названия полка не сохранится</Text>}
          <Button label="Сохранить" icon="check" disabled={!ready} onPress={save} />
          <Pair>
            <Button label="Переснять" icon="camera" tone="white" onPress={onAgain} style={{ flex: 1 }} />
            {dropButton}
          </Pair>
        </>
      }
    >
      <Whole shelf={shelf} />
      <Tag style={[s.words, { gap: 12 }]}>
        <Field label="Название полки" value={name} onChange={setName} placeholder="Например, Соки" />
        {names.length > 0 && (
          <View style={s.names}>
            {names.map((n) => {
              const on = n === cleanName(name)
              return (
                <Pressable key={n} accessibilityRole="button" accessibilityLabel={`Назвать «${n}»`} accessibilityState={{ selected: on }} onPress={() => setName(n)} style={[s.chip, on && { backgroundColor: C.ink }]}>
                  <Text numberOfLines={1} style={[T.medium, on && { color: C.white }]}>{n}</Text>
                </Pressable>
              )
            })}
          </View>
        )}
      </Tag>
      {children}
    </Screen>
  )
}

function Saved({ shelf }: { shelf: Shelf }) {
  const accent = useAccent()
  const router = useRouter()
  const point = usePoint(shelf.point)
  const shelves = useShelves()
  return (
    <Screen
      head={<Title title="Полка сохранена" />}
      foot={
        <>
          <Button label="Следующая полка в этой ТТ" icon="camera" onPress={() => router.replace({ pathname: '/capture', params: { point: shelf.point } })} />
          <Button label="Распознать товары" icon="scan" tone="ink" onPress={() => { router.dismissTo('/'); router.push({ pathname: '/pick', params: { id: shelf.id } }) }} />
          <Pair>
            <Button label="Другая ТТ" icon="folder" tone="white" onPress={() => router.replace('/where')} style={{ flex: 1 }} />
            <Button label="На главный" tone="white" onPress={() => router.dismissTo('/')} style={{ flex: 1 }} />
          </Pair>
        </>
      }
    >
      <Rail />
      <View style={{ paddingHorizontal: 12, paddingBottom: 28 }}>
        <Line title={shelfName(shelf)} text={formatMoment(shelf.createdAt, Date.now())} right={<Icon name="check" size={30} color={accent} />} top={accent} onPress={() => { router.dismissTo('/'); router.push(`/shelf/${shelf.id}`) }} />
      </View>
      {point && (
        <>
          <Rail />
          <View style={{ paddingHorizontal: 12 }}>
            <Line title={point.name} text={`Теперь в папке ${shelfCount(folders([point], shelves)[0]!.shelves.length)}`} icon={<Icon name="folder" size={30} color={accent} />} onPress={() => { router.dismissTo('/'); router.push(`/folder/${point.id}`) }} />
          </View>
        </>
      )}
    </Screen>
  )
}

const s = StyleSheet.create({
  busy: { marginHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 18, padding: 20 },
  gap: { height: 220, flexDirection: 'row', alignItems: 'center' },
  piece: { flex: 1, height: '100%' },
  words: { marginHorizontal: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 18 },
  hint: { ...T.medium, fontFamily: T.body.fontFamily, color: C.onWall, textAlign: 'center' },
  names: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, maxWidth: '100%', paddingHorizontal: 14, borderRadius: 6, backgroundColor: C.soft, justifyContent: 'center' },
})
