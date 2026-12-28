import { GolosText_400Regular, GolosText_500Medium, GolosText_600SemiBold } from '@expo-google-fonts/golos-text'
import { Oswald_500Medium, Oswald_600SemiBold, useFonts } from '@expo-google-fonts/oswald'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { useCallback, useEffect, useState } from 'react'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import { Splash } from '@/ui/Splash'
import { C } from '@/ui/theme'

SplashScreen.preventAutoHideAsync()

export default function Layout() {
  const [loaded, error] = useFonts({ GolosText_400Regular, GolosText_500Medium, GolosText_600SemiBold, Oswald_500Medium, Oswald_600SemiBold })
  const ready = loaded || error !== null
  const [splash, setSplash] = useState(true)
  const endSplash = useCallback(() => setSplash(false), [])
  useEffect(() => {
    if (ready) SplashScreen.hideAsync()
  }, [ready])
  if (!ready) return null
  return (
    <SafeAreaProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.wall } }} />
      {splash && <Splash onEnd={endSplash} />}
    </SafeAreaProvider>
  )
}
