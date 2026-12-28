import { Image } from 'expo-image'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import { photoUri } from '@/shelves/store'
import type { Shelf } from '@/shelves/types'
import { C } from './theme'

/** Готовое фото полки, а пока его нет, снимки подряд, слева направо. */
export function PhotoStrip({ shelf, height, style }: { shelf: Shelf; height: number; style?: StyleProp<ViewStyle> }) {
  if (shelf.pano) {
    return <Image source={photoUri(shelf, shelf.pano)} accessibilityLabel="Фото полки" contentFit="cover" style={[{ height, backgroundColor: C.off }, style as object]} />
  }
  return (
    <View style={[s.row, { height }, style]}>
      {shelf.photos.slice(0, 3).map((p) => (
        <Image key={p.file} source={photoUri(shelf, p)} contentFit="cover" style={s.cell} />
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', overflow: 'hidden', backgroundColor: C.off },
  cell: { flex: 1, height: '100%' },
})
