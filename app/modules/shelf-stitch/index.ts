import { requireOptionalNativeModule } from 'expo'

export type StitchStatus = 'ok' | 'need_more' | 'read_failed' | 'align_failed' | 'write_failed' | 'out_of_memory' | 'failed'
export type StitchResult = { status: StitchStatus; photo: number; width: number; height: number; error: number; agreement: number; ms: number }

type Native = { /** turns: углы поворота, радианы. shifts: сдвиги от прошлого фото, доли ширины кадра. 1e9, если неизвестно. */
  stitch(mode: 'turn' | 'walk', paths: string[], downs: number[][], turns: number[], shifts: number[], outPath: string): Promise<StitchResult> }

/** null, если приложение собрано без модуля склейки. */
export const ShelfStitch = requireOptionalNativeModule<Native>('ShelfStitch')
