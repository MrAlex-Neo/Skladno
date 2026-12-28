import { useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import type { ReactNode } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAccent } from './accent'
import { Icon, type IconName } from './Icon'
import { C, T } from './theme'

/** delete и danger красные в любой теме: по ним видно, что фото пропадут. */
type Tone = 'accent' | 'white' | 'ink' | 'danger' | 'delete'
const TONES: Record<Exclude<Tone, 'accent'>, { bg: string; fg: string }> = {
  delete: { bg: C.red, fg: C.white },
  white: { bg: C.white, fg: C.ink },
  ink: { bg: C.ink, fg: C.white },
  danger: { bg: C.white, fg: C.red },
}

/** Экран на стене: содержимое прокручивается, кнопки внизу всегда видны. */
export function Screen({ head, foot, nav, list, children }: { head: ReactNode; foot?: ReactNode; nav?: ReactNode; /** Свой список вместо обычной прокрутки. */ list?: boolean; children?: ReactNode }) {
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, backgroundColor: C.wall }}>
      <StatusBar style="dark" />
      {head}
      {list ? (
        children
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingBottom: 20 }}>
          {children}
        </ScrollView>
      )}
      {foot && <View style={[s.foot, { paddingBottom: nav ? 16 : insets.bottom + 8 }]}>{foot}</View>}
      {nav}
    </View>
  )
}

/** Шапка: стрелка назад или знак, заголовок, действия справа. */
export function Head({ title, onBack, left, children }: { title: string; onBack?: () => void; left?: ReactNode; children?: ReactNode }) {
  const insets = useSafeAreaInsets()
  return (
    <View style={[s.head, { paddingTop: insets.top + 6 }, !onBack && { paddingLeft: 16 }]}>
      {onBack && <IconButton label="Назад" icon="back" onPress={onBack} />}
      {left}
      <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[T.head, { flex: 1 }]}>{title}</Text>
      {children}
    </View>
  )
}

export function MenuButton() {
  const router = useRouter()
  return <IconButton label="О приложении" icon="menu" onPress={() => router.push('/about')} />
}

/** Крупный заголовок без шапки: результат, ошибка. */
export function Title({ title, text }: { title: string; text?: string }) {
  const insets = useSafeAreaInsets()
  return (
    <View accessibilityLiveRegion="polite" style={{ paddingTop: insets.top + 10, paddingHorizontal: 20, paddingBottom: 14 }}>
      <Text accessibilityRole="header" style={T.title}>{title}</Text>
      {text && <Text style={[T.body, { color: C.onWall }]}>{text}</Text>}
    </View>
  )
}

export const Rail = ({ thin }: { thin?: boolean }) => <View style={{ height: thin ? 8 : 12, backgroundColor: C.ink }} />

/** Ценник: висит на рейке, полоса сверху цветная или чёрная. */
export function Tag({ top, style, children }: { top?: string; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const accent = useAccent()
  return <View style={[s.tag, { borderTopColor: top ?? accent }, style]}>{children}</View>
}

/** Ценник с текстом во всю ширину. */
export function Note({ title, text, top, children }: { title?: string; text?: string; top?: string; children?: ReactNode }) {
  return (
    <Tag top={top} style={s.note}>
      {title && <Text style={T.title}>{title}</Text>}
      {text && <Text style={[T.body, title && { color: C.grey }]}>{text}</Text>}
      {children}
    </Tag>
  )
}

/** Ценник-строка: название, подпись и что-то справа. */
export function Line({ title, text, icon, right, top = C.ink, alert, onPress, role = 'button', checked }: {
  title: string
  text: string
  icon?: ReactNode
  right?: ReactNode
  top?: string
  alert?: boolean
  onPress: () => void
  role?: 'button' | 'radio'
  checked?: boolean
}) {
  return (
    <Tag top={top}>
      <Pressable accessibilityRole={role} accessibilityState={role === 'radio' ? { checked: !!checked } : undefined} onPress={onPress} style={({ pressed }) => [s.line, pressed && { opacity: 0.7 }]}>
        {icon}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={T.strong}>{title}</Text>
          <Text style={[T.small, alert && { fontFamily: T.label.fontFamily, color: C.red }]}>{text}</Text>
        </View>
        {right !== undefined ? right : <Icon name="arrow" color={alert ? C.red : C.ink} />}
      </Pressable>
    </Tag>
  )
}

/** Сведение: подпись слева, значение справа. */
export function Fact({ name, value }: { name: string; value: string }) {
  return (
    <View accessible style={s.fact}>
      <Text style={[T.medium, { fontFamily: T.body.fontFamily, color: C.grey }]}>{name}</Text>
      <Text style={[T.label, { flex: 1, textAlign: 'right' }]}>{value}</Text>
    </View>
  )
}

type Press = { label: string; onPress: () => void; disabled?: boolean; style?: StyleProp<ViewStyle> }

export function Button({ label, icon, tone = 'accent', onPress, disabled, style }: Press & { icon?: IconName; tone?: Tone }) {
  const accent = useAccent()
  const { bg, fg } = disabled ? { bg: C.off, fg: C.onWall } : tone === 'accent' ? { bg: accent, fg: C.white } : TONES[tone]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: bg, opacity: pressed ? 0.8 : 1 }, style]}
    >
      {icon && <Icon name={icon} color={fg} />}
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[T.button, { color: fg, flexShrink: 1 }]}>{label}</Text>
    </Pressable>
  )
}

export function IconButton({ label, icon, color = C.ink, solid, onPress, disabled, style }: Press & { icon: IconName; color?: string; /** Белая плашка: кнопка лежит на фото. */ solid?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={2} style={({ pressed }) => [s.icon, solid && { backgroundColor: C.white }, { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }, style]}>
      <Icon name={icon} color={color} />
    </Pressable>
  )
}

export const Pair = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: 'row', gap: 10 }}>{children}</View>

const TABS = [
  { href: '/where', label: 'Съёмка', icon: 'camera' },
  { href: '/pick', label: 'Распознавание', icon: 'scan' },
  { href: '/gallery', label: 'Галерея', icon: 'image' },
] as const

/** Нижний бар: три ценника на рейке. */
export function NavBar({ active }: { active?: '/pick' | '/gallery' }) {
  const accent = useAccent()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  return (
    <View style={{ paddingBottom: Math.max(insets.bottom - 8, 10) }}>
      <Rail />
      <View style={s.tabs}>
        {TABS.map((t) => {
          const on = t.href === active
          const go = () => (on ? undefined : active && t.href !== '/where' ? router.replace(t.href) : router.push(t.href))
          return (
            <Pressable key={t.href} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={go} style={({ pressed }) => [s.tab, on && { backgroundColor: accent }, pressed && { opacity: 0.8 }]}>
              <Icon name={t.icon} size={28} color={on ? C.white : C.ink} />
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[T.tab, { color: on ? C.white : C.ink }]}>{t.label}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

/** Вопрос снизу экрана. Нажатие мимо и «назад» ничего не делают с данными. */
export function Sheet({ open, title, text, onClose, children }: { open: boolean; title: string; text: string; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={open} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={s.shade}>
        <Pressable accessibilityLabel="Закрыть" style={{ flex: 1 }} onPress={onClose} />
        <View accessibilityViewIsModal style={{ backgroundColor: C.wall, paddingBottom: insets.bottom + 8 }}>
          <Rail />
          <Tag style={[s.note, { marginBottom: 18 }]}>
            <Text accessibilityRole="header" style={[T.head, { fontSize: 32 }]}>{title}</Text>
            <Text style={[T.body, { color: C.grey }]}>{text}</Text>
          </Tag>
          <View style={{ paddingHorizontal: 12, gap: 10 }}>{children}</View>
        </View>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 60, paddingHorizontal: 8, paddingBottom: 8 },
  foot: { paddingHorizontal: 12, paddingTop: 10, gap: 10 },
  tag: { backgroundColor: C.white, borderTopWidth: 8, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, boxShadow: '0px 3px 0px rgba(23,24,26,0.18)' },
  note: { marginHorizontal: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 18, gap: 4 },
  line: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12 },
  fact: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 6, borderTopWidth: 1, borderColor: C.line },
  button: { minHeight: 62, borderRadius: 6, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  icon: { width: 48, height: 48, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', gap: 10, paddingHorizontal: 12 },
  tab: { flex: 1, height: 78, alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 4, backgroundColor: C.white, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, boxShadow: '0px 3px 0px rgba(23,24,26,0.18)' },
  shade: { flex: 1, backgroundColor: 'rgba(23,24,26,0.66)' },
})
