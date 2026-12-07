import { create } from 'zustand'
import type { NoteValue } from '@shared/score/types'

export type EditorMode = 'timeline' | 'score'

/** Estado de la interfaz de la partitura (lo que se guarda va en el beatmap, no aquí). */
interface ScoreUiState {
  /** Interruptor: línea de tiempo o partitura. */
  mode: EditorMode
  activeTrackId: string | null
  selectedNoteId: string | null
  /** Herramienta actual: figura, puntillos, tresillo, silencio y alteración. */
  value: NoteValue
  dots: 0 | 1 | 2
  triplet: boolean
  rest: boolean
  accidental: -1 | 0 | 1
  /** Elemento de percusión elegido (bombo, caja...). */
  piece: string | null
  /** Traste por defecto al hacer clic en una tablatura. */
  fret: number
  /** Las notas de la partitura suenan durante la reproducción. */
  soundOn: boolean
  setSound(on: boolean): void
  setMode(mode: EditorMode): void
  toggleMode(): void
  setActiveTrack(id: string | null): void
  selectNote(id: string | null): void
  setTool(patch: Partial<Pick<ScoreUiState, 'value' | 'dots' | 'triplet' | 'rest' | 'accidental' | 'piece' | 'fret'>>): void
}

export const useScoreUi = create<ScoreUiState>((set) => ({
  mode: 'timeline',
  activeTrackId: null,
  selectedNoteId: null,
  value: 'q',
  dots: 0,
  triplet: false,
  rest: false,
  accidental: 0,
  piece: null,
  fret: 0,
  soundOn: true,
  setSound: (soundOn) => set({ soundOn }),
  setMode: (mode) => set({ mode }),
  toggleMode: () => set((s) => ({ mode: s.mode === 'timeline' ? 'score' : 'timeline' })),
  setActiveTrack: (activeTrackId) => set({ activeTrackId, selectedNoteId: null }),
  selectNote: (selectedNoteId) => set({ selectedNoteId }),
  setTool: (patch) => set(patch)
}))
