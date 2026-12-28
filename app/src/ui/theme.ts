import type { TextStyle } from 'react-native'

export const C = {
  ink: '#17181A',
  red: '#D9371E',
  /** Стена, на которой висят рейки с ценниками. */
  wall: '#D5D1C8',
  white: '#FFFFFF',
  grey: '#5F5E5A',
  /** Мелкий текст прямо на стене: серый на ней плохо читается. */
  onWall: '#54524D',
  off: '#C3BFB6',
  line: '#E4E2DD',
  soft: '#F1EFEB',
  border: '#85837D',
} as const

const sans = (w: '400Regular' | '500Medium' | '600SemiBold') => ({ fontFamily: `GolosText_${w}` })
const narrow = (w: '500Medium' | '600SemiBold') => ({ fontFamily: `Oswald_${w}` })

export const T = {
  body: { ...sans('400Regular'), fontSize: 17, lineHeight: 24, color: C.ink },
  small: { ...sans('400Regular'), fontSize: 15, lineHeight: 20, color: C.grey },
  medium: { ...sans('500Medium'), fontSize: 16, lineHeight: 22, color: C.ink },
  label: { ...sans('600SemiBold'), fontSize: 16, lineHeight: 21, color: C.ink },
  strong: { ...sans('600SemiBold'), fontSize: 19, lineHeight: 25, color: C.ink },
  button: { ...sans('600SemiBold'), fontSize: 18, lineHeight: 24 },
  tab: { ...sans('600SemiBold'), fontSize: 14, lineHeight: 18 },
  head: { ...narrow('600SemiBold'), fontSize: 34, lineHeight: 44, color: C.ink },
  title: { ...narrow('600SemiBold'), fontSize: 38, lineHeight: 48, color: C.ink },
  number: { ...narrow('600SemiBold'), color: C.ink },
  unit: { ...narrow('500Medium'), fontSize: 24, lineHeight: 32, color: C.ink },
} satisfies Record<string, TextStyle>
