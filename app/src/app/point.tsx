import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Alert, Text } from 'react-native'

import { shelfCount } from '@/shelves/format'
import { cleanName, folders, samePoint } from '@/shelves/points'
import { createPoint, renamePoint, usePoint, usePoints, useShelves } from '@/shelves/store'
import { Button, Head, Rail, Screen, Tag } from '@/ui/controls'
import { Field } from '@/ui/Field'
import { C, T } from '@/ui/theme'

/** Название ТТ. id: переименовать. from=gallery: создать папку, но пока не снимать. */
export default function PointScreen() {
  const router = useRouter()
  const { id, from } = useLocalSearchParams<{ id?: string; from?: string }>()
  const editing = usePoint(id)
  const points = usePoints()
  const shelves = useShelves()
  const [name, setName] = useState(editing?.name ?? '')
  const same = samePoint(points, name, id)
  const inside = same && folders([same], shelves)[0]!.shelves.length
  const ready = !!cleanName(name) && !same

  const shoot = (point: string) => {
    // под нами мог остаться выбор ТТ: после съёмки к нему возвращаться не нужно
    router.dismissTo('/')
    router.push({ pathname: '/capture', params: { point } })
  }
  const submit = () => {
    if (!ready) return
    try {
      if (id) {
        renamePoint(id, name)
        return router.back()
      }
      const point = createPoint(name)
      if (from === 'gallery') router.replace(`/folder/${point.id}`)
      else shoot(point.id)
    } catch (e) {
      console.warn(e)
      Alert.alert('Не сохранилось', 'Проверьте, хватает ли места на телефоне, и попробуйте ещё раз.')
    }
  }

  return (
    <Screen
      head={<Head title={id ? 'Название ТТ' : 'Новая ТТ'} onBack={() => router.back()} />}
      foot={
        <>
          {!cleanName(name) && <Text style={[T.medium, { fontFamily: T.body.fontFamily, color: C.onWall, textAlign: 'center' }]}>Впишите название, чтобы продолжить</Text>}
          {same && !id && from !== 'gallery' ? (
            <Button label="Снимать в этой ТТ" icon="camera" onPress={() => shoot(same.id)} />
          ) : (
            <Button label={id ? 'Сохранить' : from === 'gallery' ? 'Создать папку' : 'Создать и снимать'} icon={id ? 'check' : from === 'gallery' ? 'folder' : 'camera'} disabled={!ready} onPress={submit} />
          )}
        </>
      }
    >
      <Rail />
      <Tag style={{ marginHorizontal: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 18, gap: 10 }}>
        <Field
          autoFocus
          label="Название торговой точки"
          value={name}
          onChange={setName}
          onDone={submit}
          placeholder="Например, Маркет на Навои"
          error={same ? inside ? `Такая ТТ уже есть, в ней ${shelfCount(inside)}` : 'Такая ТТ уже есть, пока пустая' : undefined}
        />
        {!same && <Text style={T.small}>Полки этой ТТ будут лежать в одной папке</Text>}
      </Tag>
    </Screen>
  )
}
