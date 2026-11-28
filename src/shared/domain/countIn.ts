import type { BeatGrid } from './BeatGrid'

const WORDS = ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce']

export interface CountBeat {
  /** Instante (ms de la canción) en que el bot dice el número. */
  timeMs: number
  /** 1, 2, 3, ... */
  number: number
  word: string
}

/**
 * Conteo del bot antes de una sección: un número por pulso, tantos como tiempos tenga el compás
 * en ese punto (1-2-3 en 3/4, 1-2-3-4 en 4/4). El último número cae un pulso antes de `startMs`,
 * así la sección empieza justo en el "uno" siguiente.
 */
export function countInBeats(grid: BeatGrid, startMs: number): CountBeat[] {
  const n = grid.beatsPerBarAt(startMs)
  const interval = grid.intervalAt(Math.max(0, startMs - 1))
  return Array.from({ length: n }, (_, i) => ({
    timeMs: startMs - (n - i) * interval,
    number: i + 1,
    word: WORDS[i] ?? String(i + 1)
  }))
}

/** "1-2-3-4" (o "1-2-3" en 3/4): cómo se muestra el conteo de una sección. */
export function countInLabel(grid: BeatGrid, startMs: number): string {
  return countInBeats(grid, startMs).map((c) => c.number).join('-')
}
