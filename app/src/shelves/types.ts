export type ShelfPhoto = {
  /** Имя файла внутри папки полки. Оригинал не изменяется. */
  file: string
  width: number
  height: number
  takenAt: number
  /** Проход вдоль полки: сдвиг от прошлого фото, в долях ширины кадра. */
  shift?: number
  /** Перед этим фото телефон вели слишком быстро, сдвигу нельзя верить. */
  rushed?: boolean
  /** Снято позже, чтобы закрыть разрыв между соседними фото. */
  bridge?: boolean
  /** Человек посмотрел на стык с прошлым фото и сказал, что всё верно. */
  checked?: boolean
}

/** turn: стоим на месте и поворачиваемся. walk: идём вдоль полки. */
export type ShootMode = 'turn' | 'walk'

export type Shelf = {
  id: string
  name: string
  createdAt: number
  /** draft: съёмку ещё не закончили. review: снята, но человек ещё не решил, сохранять ли. */
  status: 'draft' | 'review' | 'saved'
  /** Торговая точка, в папке которой лежит полка. */
  point?: string
  /** Пусто у собранной полки, исходники которой удалили. */
  photos: ShelfPhoto[]
  /** Как снимали. Нет у полок, снятых до появления двух способов. */
  mode?: ShootMode
  /** Одно фото, собранное из всех. Пропадает, если набор фото изменился. */
  pano?: { file: string; width: number; height: number }
}

/** Торговая точка (ТТ). Человек вписывает только название. */
export type Point = { id: string; name: string; createdAt: number }
