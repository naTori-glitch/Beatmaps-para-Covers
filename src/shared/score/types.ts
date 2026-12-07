/** Partitura: se guarda dentro del documento JSONB del beatmap (`data.score`). */

/**
 * Sistema de notación de una pista (ver docs/PARTITURAS.md):
 * - treble / bass / alto: pentagrama en clave de sol, fa o do
 * - grand: sistema de piano (sol + fa)
 * - percussion: pentagrama de percusión (cada línea/espacio es un elemento)
 * - percussion1: percusión de una línea
 * - tab: tablatura (una línea por cuerda, números = trastes)
 * - slash: notación rítmica de barras (rasgueo)
 */
export type Notation = 'treble' | 'bass' | 'alto' | 'grand' | 'percussion' | 'percussion1' | 'tab' | 'slash'

/** Figura: redonda, blanca, negra, corchea, semicorchea, fusa. */
export type NoteValue = 'w' | 'h' | 'q' | '8' | '16' | '32'

export interface ScoreNote {
  id: string
  /** Posición en pulsos (negras) desde el inicio de la canción; admite fracciones. */
  beat: number
  value: NoteValue
  /** 0, 1 (puntillo) o 2 (doble puntillo). */
  dots?: number
  /** Tresillo: dura 2/3 de la figura. */
  triplet?: boolean
  /** Silencio. */
  rest?: boolean
  /** Altura real (MIDI, 60 = Do 4) para instrumentos con altura. */
  pitch?: number
  /** Cómo escribir las alteraciones: con sostenido o con bemol. */
  spelling?: 'sharp' | 'flat'
  /** Elemento de percusión (bombo, caja, hi-hat...). */
  piece?: string
  /** Cuerda en tablatura (0 = la más aguda). */
  string?: number
  /** Intensidad 0..1. */
  velocity?: number
}

export interface ScoreTrack {
  id: string
  /** Clave del catálogo SCORE_INSTRUMENTS. */
  instrument: string
  name: string
  notation: Notation
  /** Instrumentos transpositores (trompeta en Si♭, saxo...): ver la nota escrita en vez de la real. */
  transposing: boolean
  /** 0 a 1.5 */
  volume: number
  muted: boolean
  notes: ScoreNote[]
}

export interface ScoreData {
  tracks: ScoreTrack[]
}

export const MAX_TRACKS = 32
export const MAX_NOTES_PER_TRACK = 10000
