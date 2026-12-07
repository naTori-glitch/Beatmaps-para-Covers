import type { Notation, NoteValue, ScoreNote } from './types'

export interface NoteValueInfo {
  value: NoteValue
  label: string
  /** Duración en negras. */
  beats: number
  /** Atajo de teclado (como en MuseScore): 2 = fusa ... 7 = redonda. */
  key: string
  glyph: string
  restGlyph: string
}

export const NOTE_VALUES: NoteValueInfo[] = [
  { value: 'w', label: 'Redonda', beats: 4, key: '7', glyph: '𝅝', restGlyph: '𝄻' },
  { value: 'h', label: 'Blanca', beats: 2, key: '6', glyph: '𝅗𝅥', restGlyph: '𝄼' },
  { value: 'q', label: 'Negra', beats: 1, key: '5', glyph: '♩', restGlyph: '𝄽' },
  { value: '8', label: 'Corchea', beats: 0.5, key: '4', glyph: '♪', restGlyph: '𝄾' },
  { value: '16', label: 'Semicorchea', beats: 0.25, key: '3', glyph: '𝅘𝅥𝅯', restGlyph: '𝄿' },
  { value: '32', label: 'Fusa', beats: 0.125, key: '2', glyph: '𝅘𝅥𝅰', restGlyph: '𝅀' }
]

export const valueInfo = (v: NoteValue): NoteValueInfo => NOTE_VALUES.find((n) => n.value === v) ?? NOTE_VALUES[2]

/** Duración real en negras, con puntillos y tresillo. */
export function noteBeats(n: Pick<ScoreNote, 'value' | 'dots' | 'triplet'>): number {
  const base = valueInfo(n.value).beats
  const dots = n.dots === 2 ? 1.75 : n.dots === 1 ? 1.5 : 1
  return base * dots * (n.triplet ? 2 / 3 : 1)
}

// ---------- Alturas ----------

const LETTER_SEMITONES = [0, 2, 4, 5, 7, 9, 11]
export const LETTER_NAMES = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si']
export const LETTER_KEYS = ['c', 'd', 'e', 'f', 'g', 'a', 'b']

export interface Spelled {
  /** 0 = Do ... 6 = Si */
  letter: number
  /** -1 bemol, 0 natural, 1 sostenido */
  acc: number
  octave: number
}

const SHARP_SPELLING: [number, number][] = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]]
const FLAT_SPELLING: [number, number][] = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]]

export function spell(midi: number, pref: 'sharp' | 'flat' = 'sharp'): Spelled {
  const pc = ((midi % 12) + 12) % 12
  const [letter, acc] = (pref === 'flat' ? FLAT_SPELLING : SHARP_SPELLING)[pc]
  return { letter, acc, octave: Math.floor(midi / 12) - 1 }
}

export function spelledToMidi(s: Spelled): number {
  return (s.octave + 1) * 12 + LETTER_SEMITONES[s.letter] + s.acc
}

/** "Do#4", "Si♭3" */
export function noteName(midi: number, pref: 'sharp' | 'flat' = 'sharp'): string {
  const s = spell(midi, pref)
  return `${LETTER_NAMES[s.letter]}${s.acc === 1 ? '♯' : s.acc === -1 ? '♭' : ''}${s.octave}`
}

/** Escalón diatónico absoluto (Do0 = 0, Re0 = 1...). */
export const diatonicStep = (s: Spelled): number => s.octave * 7 + s.letter

export type Clef = 'treble' | 'bass' | 'alto'

/** Escalón diatónico de la línea inferior de cada clave: Mi4 (sol), Sol2 (fa), Fa3 (do en 3.ª). */
const CLEF_BOTTOM: Record<Clef, number> = { treble: 4 * 7 + 2, bass: 2 * 7 + 4, alto: 3 * 7 + 3 }

/** Posición en el pentagrama en medios espacios desde la línea inferior (0 = 1.ª línea, 1 = 1.er espacio...). */
export function staffPosition(writtenMidi: number, clef: Clef, pref: 'sharp' | 'flat' = 'sharp'): number {
  return diatonicStep(spell(writtenMidi, pref)) - CLEF_BOTTOM[clef]
}

/** Nota natural en una posición del pentagrama, más la alteración elegida. */
export function midiAtPosition(pos: number, clef: Clef, acc = 0): number {
  const step = CLEF_BOTTOM[clef] + pos
  const octave = Math.floor(step / 7)
  const letter = ((step % 7) + 7) % 7
  return spelledToMidi({ letter, acc, octave })
}

export const clampMidi = (m: number): number => Math.max(0, Math.min(127, Math.round(m)))

/** En el sistema de piano, las notas desde el Do central van al pentagrama de arriba. */
export const grandStaffClef = (writtenMidi: number): Clef => (writtenMidi >= 60 ? 'treble' : 'bass')

export const isPitchedNotation = (n: Notation): boolean => n === 'treble' || n === 'bass' || n === 'alto' || n === 'grand' || n === 'tab' || n === 'slash'
export const isPercussionNotation = (n: Notation): boolean => n === 'percussion' || n === 'percussion1'

// ---------- Tablatura ----------

export const MAX_FRET = 24

/** Cuerda más cómoda para una nota: la de traste más bajo que no sea negativo. */
export function bestString(midi: number, tuning: number[]): number | null {
  let best: number | null = null
  tuning.forEach((open, i) => {
    const fret = midi - open
    if (fret < 0 || fret > MAX_FRET) return
    if (best === null || fret < midi - tuning[best]) best = i
  })
  return best
}

export function fretOf(note: Pick<ScoreNote, 'pitch' | 'string'>, tuning: number[]): { string: number; fret: number } | null {
  if (note.pitch === undefined) return null
  const s = note.string !== undefined && note.string < tuning.length && note.pitch - tuning[note.string] >= 0 ? note.string : bestString(note.pitch, tuning)
  if (s === null) return null
  return { string: s, fret: note.pitch - tuning[s] }
}
