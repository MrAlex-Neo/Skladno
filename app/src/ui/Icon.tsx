import Svg, { Path } from 'react-native-svg'

const PATHS = {
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM15.5 13a3.5 3.5 0 1 1-7 0a3.5 3.5 0 0 1 7 0',
  scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 9v6M12 9v6M16 9v6',
  back: 'M15 5l-7 7 7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  bin: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  undo: 'M9 7L4 12l5 5M4 12h10a5 5 0 0 1 0 10',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4',
  turn: 'M4 15a8 8 0 0 1 16 0M16.5 12l3.5 3.5 2.5-4M12 19v.01',
  walk: 'M3 12h18M16 7l5 5-5 5M3 6v12',
  torch: 'M13 3L6 13h5l-1 8 8-11h-6z',
  folder: 'M3 6h6l2 3h10v10H3z',
  plus: 'M12 5v14M5 12h14',
  menu: 'M4 7h16M4 12h16M4 17h16',
  pen: 'M4 20l1-5L16 4l4 4L9 19z',
  share: 'M12 15V4M8 7.5L12 3.5l4 4M5 12v8h14v-8',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 24, color = '#17181A' }: { name: IconName; size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={PATHS[name]} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}
