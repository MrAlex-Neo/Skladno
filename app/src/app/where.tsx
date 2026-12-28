import { Redirect, useRouter } from 'expo-router'
import { View } from 'react-native'

import { formatDay, shelfCount } from '@/shelves/format'
import { folders } from '@/shelves/points'
import { usePoints, useShelves } from '@/shelves/store'
import { useAccent } from '@/ui/accent'
import { Button, Head, Line, Rail, Screen } from '@/ui/controls'
import { Icon } from '@/ui/Icon'
import { C } from '@/ui/theme'

/** Перед съёмкой: в какой торговой точке снимаем. */
export default function Where() {
  const accent = useAccent()
  const router = useRouter()
  const list = folders(usePoints(), useShelves())
  if (!list.length) return <Redirect href="/point" />
  const now = Date.now()
  return (
    <Screen
      head={<Head title="Где снимаете?" onBack={() => router.back()} />}
      foot={<Button label="Новая ТТ" icon="plus" tone="ink" onPress={() => router.push('/point')} />}
    >
      <Rail />
      <View style={{ paddingHorizontal: 12, gap: 14 }}>
        {list.map((p, i) => (
          <Line
            key={p.id}
            title={p.name}
            text={!p.shelves.length ? 'Пока пусто' : p.usedAt ? `${shelfCount(p.shelves.length)}, ${formatDay(p.usedAt, now).toLowerCase()}` : shelfCount(p.shelves.length)}
            icon={<Icon name="folder" size={30} color={accent} />}
            top={i === 0 ? accent : C.ink}
            onPress={() => router.replace({ pathname: '/capture', params: { point: p.id } })}
          />
        ))}
      </View>
    </Screen>
  )
}
