import { Image } from 'expo-image'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useState } from 'react'
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { shelfName } from '@/shelves/format'
import { mainPhoto } from '@/shelves/photos'
import { photoUri, useShelf } from '@/shelves/store'
import { useAccent } from '@/ui/accent'
import { IconButton } from '@/ui/controls'
import { C, T } from '@/ui/theme'

/** Фото крупно: листать вбок, на iPhone ещё и увеличивать двумя пальцами. Внизу вся полка с рамкой видимого места. */
export default function PhotoScreen() {
  const accent = useAccent()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const { id } = useLocalSearchParams<{ id: string }>()
  const shelf = useShelf(id)
  const [at, setAt] = useState({ x: 0, y: 0, zoom: 1 })
  const photo = shelf && mainPhoto(shelf)
  if (!shelf || !photo) return null

  const uri = photoUri(shelf, photo)
  const headHigh = insets.top + 66
  const ratio = photo.width / photo.height
  const mapHeight = Math.min(84, (width - 24) / ratio)
  const mapWidth = mapHeight * ratio
  const high = height - headHigh - insets.bottom - 24 - 84
  const wide = high * ratio
  const k = mapWidth / (wide * at.zoom)
  const left = Math.max(0, at.x * k)
  const top = Math.max(0, at.y * k)

  return (
    <View style={{ flex: 1, backgroundColor: C.ink }}>
      <StatusBar style="light" />
      <View style={[s.head, { paddingTop: insets.top + 6, height: headHigh }]}>
        <IconButton label="Закрыть фото" icon="close" solid onPress={() => router.back()} />
        <Text numberOfLines={1} style={[T.head, { flex: 1, fontSize: 28, color: C.white }]}>{shelfName(shelf)}</Text>
      </View>
      <ScrollView
        horizontal
        maximumZoomScale={4}
        minimumZoomScale={Math.min(1, width / wide)}
        centerContent
        scrollEventThrottle={32}
        onScroll={(e) => setAt({ x: e.nativeEvent.contentOffset.x, y: e.nativeEvent.contentOffset.y, zoom: e.nativeEvent.zoomScale || 1 })}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        style={{ height: high, flexGrow: 0 }}
      >
        <Image source={uri} accessibilityLabel={shelfName(shelf)} allowDownscaling={false} style={{ height: high, width: wide }} />
      </ScrollView>
      <View accessible={false} style={{ marginTop: 12, marginLeft: 12, width: mapWidth, height: mapHeight, overflow: 'hidden' }}>
        <Image source={uri} contentFit="cover" style={StyleSheet.absoluteFill} />
        <View style={[s.frame, { borderColor: accent, left, top, width: Math.min(width * k, mapWidth - left), height: Math.min(high * k, mapHeight - top) }]} />
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingBottom: 12 },
  frame: { position: 'absolute', borderWidth: 3 },
})
