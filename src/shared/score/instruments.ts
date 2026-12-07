import type { Notation } from './types'

/** Sonido del sintetizador con el que suena cada pista. */
export type SynthKind =
  | 'pluck' | 'nylon' | 'electric' | 'bass' | 'piano' | 'organ' | 'synth' | 'bowed' | 'flute'
  | 'reed' | 'brass' | 'voice' | 'mallet' | 'bell' | 'timpani' | 'accordion' | 'drums'

export type PercussionSound =
  | 'kick' | 'snare' | 'rim' | 'hat' | 'hatOpen' | 'crash' | 'ride' | 'tom' | 'conga' | 'wood'
  | 'cowbell' | 'shaker' | 'tambourine' | 'guiro' | 'clap' | 'triangle'

export type NoteHead = 'normal' | 'x' | 'xo' | 'triangle' | 'diamond'

export interface PercussionPiece {
  key: string
  label: string
  /** Posición en el pentagrama (medios espacios desde la 1.ª línea; la línea central es 4). */
  pos: number
  head: NoteHead
  sound: PercussionSound
  /** Afinación en Hz para tambores (toms, congas...). */
  tune?: number
}

export type ScoreCategory = 'Percusión' | 'Cuerdas pulsadas' | 'Cuerdas frotadas' | 'Teclados' | 'Vientos madera' | 'Vientos metal' | 'Voces' | 'Andinos' | 'Latinos'

export const SCORE_CATEGORIES: ScoreCategory[] = ['Percusión', 'Cuerdas pulsadas', 'Cuerdas frotadas', 'Teclados', 'Vientos madera', 'Vientos metal', 'Voces', 'Andinos', 'Latinos']

export interface ScoreInstrument {
  key: string
  name: string
  category: ScoreCategory
  /** Notación por defecto y las otras que admite. */
  notation: Notation
  notations: Notation[]
  /** Rango real (MIDI) para instrumentos con altura. */
  range?: [number, number]
  /** Octava propia de la clave (guitarra y bajo se escriben 1 octava más agudos: +12). */
  writtenOctave?: number
  /** Transposición del instrumento (Si♭ = +2, Mi♭ alto = +9...). Se aplica si la pista la activa. */
  transpose?: number
  /** Afinación de las cuerdas al aire, de la más aguda a la más grave (MIDI). */
  tuning?: number[]
  pieces?: PercussionPiece[]
  synth: SynthKind
  color: string
}

// ---------- Sets de percusión ----------

const DRUM_KIT: PercussionPiece[] = [
  { key: 'crash', label: 'Crash', pos: 10, head: 'x', sound: 'crash' },
  { key: 'hihat', label: 'Hi-hat cerrado', pos: 9, head: 'x', sound: 'hat' },
  { key: 'hihat_abierto', label: 'Hi-hat abierto', pos: 9, head: 'xo', sound: 'hatOpen' },
  { key: 'ride', label: 'Ride', pos: 8, head: 'x', sound: 'ride' },
  { key: 'tom1', label: 'Tom 1 (agudo)', pos: 7, head: 'normal', sound: 'tom', tune: 220 },
  { key: 'tom2', label: 'Tom 2 (medio)', pos: 6, head: 'normal', sound: 'tom', tune: 170 },
  { key: 'caja', label: 'Caja / redoblante', pos: 5, head: 'normal', sound: 'snare' },
  { key: 'aro', label: 'Aro (rimshot)', pos: 5, head: 'x', sound: 'rim' },
  { key: 'tom_piso', label: 'Tom de piso', pos: 3, head: 'normal', sound: 'tom', tune: 110 },
  { key: 'bombo', label: 'Bombo', pos: 1, head: 'normal', sound: 'kick' },
  { key: 'hihat_pie', label: 'Hi-hat con pie', pos: -1, head: 'x', sound: 'hat' }
]

const single = (pieces: Omit<PercussionPiece, 'pos'>[], positions = [4, 6, 2]): PercussionPiece[] =>
  pieces.map((p, i) => ({ ...p, pos: positions[i] ?? 4 }))

const TIMBALES: PercussionPiece[] = [
  { key: 'cencerro', label: 'Cencerro', pos: 9, head: 'triangle', sound: 'cowbell' },
  { key: 'cascara', label: 'Cáscara (borde)', pos: 8, head: 'x', sound: 'wood' },
  { key: 'timbal_alto', label: 'Timbal alto (macho)', pos: 5, head: 'normal', sound: 'tom', tune: 420 },
  { key: 'timbal_bajo', label: 'Timbal bajo (hembra)', pos: 3, head: 'normal', sound: 'tom', tune: 300 },
  { key: 'bombo_timbal', label: 'Bombo', pos: 1, head: 'normal', sound: 'kick' }
]
const CONGAS: PercussionPiece[] = [
  { key: 'quinto', label: 'Quinto', pos: 7, head: 'normal', sound: 'conga', tune: 340 },
  { key: 'slap', label: 'Slap (golpe seco)', pos: 7, head: 'x', sound: 'clap' },
  { key: 'conga', label: 'Conga', pos: 5, head: 'normal', sound: 'conga', tune: 260 },
  { key: 'tumba', label: 'Tumba', pos: 3, head: 'normal', sound: 'conga', tune: 195 }
]
const BONGO: PercussionPiece[] = [
  { key: 'macho', label: 'Macho (agudo)', pos: 6, head: 'normal', sound: 'conga', tune: 480 },
  { key: 'hembra', label: 'Hembra (grave)', pos: 2, head: 'normal', sound: 'conga', tune: 340 }
]
const CAJON: PercussionPiece[] = [
  { key: 'cajon_agudo', label: 'Golpe agudo (borde)', pos: 6, head: 'normal', sound: 'snare' },
  { key: 'cajon_grave', label: 'Golpe grave (centro)', pos: 2, head: 'normal', sound: 'kick' }
]
const BOMBO_LEGUERO: PercussionPiece[] = [
  { key: 'aro_leguero', label: 'Aro (madera)', pos: 6, head: 'x', sound: 'wood' },
  { key: 'parche', label: 'Parche', pos: 2, head: 'normal', sound: 'kick' }
]

// ---------- Afinaciones (de la cuerda más aguda a la más grave) ----------

const GUITAR = [64, 59, 55, 50, 45, 40] // Mi4 Si3 Sol3 Re3 La2 Mi2
const BASS4 = [43, 38, 33, 28] // Sol2 Re2 La1 Mi1
const BASS5 = [43, 38, 33, 28, 23]
const UKULELE = [69, 64, 60, 67] // La4 Mi4 Do4 Sol4 (Sol reentrante)
const MANDOLIN = [76, 69, 62, 55]
const CHARANGO = [76, 69, 76, 72, 67] // Mi5 La4 Mi5 Do5 Sol4 (5 órdenes)
const RONROCO = [71, 64, 71, 67, 62]
const CUATRO = [71, 66, 62, 57] // Cuatro venezolano: La Re Fa# Si
const REQUINTO = [69, 64, 60, 55, 50, 45]

const PITCHED_STAFF: Notation[] = ['treble']
const pluckedNotations: Notation[] = ['treble', 'tab', 'slash']

export const SCORE_INSTRUMENTS: ScoreInstrument[] = [
  // Percusión
  { key: 'bateria', name: 'Batería', category: 'Percusión', notation: 'percussion', notations: ['percussion'], pieces: DRUM_KIT, synth: 'drums', color: '#fbbf24' },
  { key: 'timpani', name: 'Timbales de orquesta (timpani)', category: 'Percusión', notation: 'bass', notations: ['bass'], range: [40, 57], synth: 'timpani', color: '#f59e0b' },
  { key: 'pandereta', name: 'Pandereta', category: 'Percusión', notation: 'percussion1', notations: ['percussion1'], pieces: single([{ key: 'golpe', label: 'Golpe', head: 'normal', sound: 'tambourine' }, { key: 'sacudida', label: 'Sacudida', head: 'x', sound: 'shaker' }]), synth: 'drums', color: '#facc15' },
  { key: 'triangulo', name: 'Triángulo', category: 'Percusión', notation: 'percussion1', notations: ['percussion1'], pieces: single([{ key: 'triangulo', label: 'Golpe', head: 'triangle', sound: 'triangle' }]), synth: 'drums', color: '#fde047' },
  { key: 'palmas', name: 'Palmas', category: 'Percusión', notation: 'percussion1', notations: ['percussion1'], pieces: single([{ key: 'palma', label: 'Palmada', head: 'x', sound: 'clap' }]), synth: 'drums', color: '#fcd34d' },
  { key: 'marimba', name: 'Marimba', category: 'Percusión', notation: 'grand', notations: ['grand', 'treble'], range: [45, 96], synth: 'mallet', color: '#fb923c' },
  { key: 'xilofono', name: 'Xilófono', category: 'Percusión', notation: 'treble', notations: PITCHED_STAFF, range: [65, 108], writtenOctave: -12, synth: 'mallet', color: '#fdba74' },
  { key: 'vibrafono', name: 'Vibráfono', category: 'Percusión', notation: 'treble', notations: PITCHED_STAFF, range: [53, 89], synth: 'bell', color: '#fed7aa' },
  { key: 'glockenspiel', name: 'Glockenspiel', category: 'Percusión', notation: 'treble', notations: PITCHED_STAFF, range: [79, 108], writtenOctave: -24, synth: 'bell', color: '#ffedd5' },

  // Cuerdas pulsadas
  { key: 'guitarra', name: 'Guitarra acústica', category: 'Cuerdas pulsadas', notation: 'treble', notations: pluckedNotations, range: [40, 88], writtenOctave: 12, tuning: GUITAR, synth: 'pluck', color: '#a78bfa' },
  { key: 'guitarra_clasica', name: 'Guitarra clásica', category: 'Cuerdas pulsadas', notation: 'treble', notations: pluckedNotations, range: [40, 83], writtenOctave: 12, tuning: GUITAR, synth: 'nylon', color: '#c4b5fd' },
  { key: 'guitarra_electrica', name: 'Guitarra eléctrica', category: 'Cuerdas pulsadas', notation: 'tab', notations: pluckedNotations, range: [40, 88], writtenOctave: 12, tuning: GUITAR, synth: 'electric', color: '#8b5cf6' },
  { key: 'bajo', name: 'Bajo eléctrico (4 cuerdas)', category: 'Cuerdas pulsadas', notation: 'bass', notations: ['bass', 'tab'], range: [28, 67], writtenOctave: 12, tuning: BASS4, synth: 'bass', color: '#7c3aed' },
  { key: 'bajo5', name: 'Bajo de 5 cuerdas', category: 'Cuerdas pulsadas', notation: 'tab', notations: ['bass', 'tab'], range: [23, 67], writtenOctave: 12, tuning: BASS5, synth: 'bass', color: '#6d28d9' },
  { key: 'ukelele', name: 'Ukelele', category: 'Cuerdas pulsadas', notation: 'treble', notations: pluckedNotations, range: [60, 81], tuning: UKULELE, synth: 'nylon', color: '#ddd6fe' },
  { key: 'mandolina', name: 'Mandolina', category: 'Cuerdas pulsadas', notation: 'treble', notations: pluckedNotations, range: [55, 88], tuning: MANDOLIN, synth: 'pluck', color: '#e9d5ff' },
  { key: 'requinto', name: 'Requinto', category: 'Cuerdas pulsadas', notation: 'treble', notations: pluckedNotations, range: [45, 93], writtenOctave: 12, tuning: REQUINTO, synth: 'nylon', color: '#d8b4fe' },
  { key: 'arpa', name: 'Arpa', category: 'Cuerdas pulsadas', notation: 'grand', notations: ['grand'], range: [24, 103], synth: 'pluck', color: '#f0abfc' },

  // Cuerdas frotadas
  { key: 'violin', name: 'Violín', category: 'Cuerdas frotadas', notation: 'treble', notations: PITCHED_STAFF, range: [55, 103], synth: 'bowed', color: '#c084fc' },
  { key: 'viola', name: 'Viola', category: 'Cuerdas frotadas', notation: 'alto', notations: ['alto', 'treble'], range: [48, 91], synth: 'bowed', color: '#a855f7' },
  { key: 'violonchelo', name: 'Violonchelo', category: 'Cuerdas frotadas', notation: 'bass', notations: ['bass'], range: [36, 76], synth: 'bowed', color: '#9333ea' },
  { key: 'contrabajo', name: 'Contrabajo', category: 'Cuerdas frotadas', notation: 'bass', notations: ['bass'], range: [28, 67], writtenOctave: 12, synth: 'bowed', color: '#7e22ce' },

  // Teclados
  { key: 'piano', name: 'Piano', category: 'Teclados', notation: 'grand', notations: ['grand'], range: [21, 108], synth: 'piano', color: '#facc15' },
  { key: 'teclado', name: 'Teclado / sintetizador', category: 'Teclados', notation: 'grand', notations: ['grand', 'treble'], range: [21, 108], synth: 'synth', color: '#eab308' },
  { key: 'organo', name: 'Órgano', category: 'Teclados', notation: 'grand', notations: ['grand'], range: [24, 96], synth: 'organ', color: '#ca8a04' },
  { key: 'acordeon', name: 'Acordeón', category: 'Teclados', notation: 'grand', notations: ['grand', 'treble'], range: [41, 93], synth: 'accordion', color: '#a16207' },

  // Vientos madera
  { key: 'flauta', name: 'Flauta traversa', category: 'Vientos madera', notation: 'treble', notations: PITCHED_STAFF, range: [60, 96], synth: 'flute', color: '#67e8f9' },
  { key: 'flautin', name: 'Flautín (piccolo)', category: 'Vientos madera', notation: 'treble', notations: PITCHED_STAFF, range: [74, 108], writtenOctave: -12, synth: 'flute', color: '#a5f3fc' },
  { key: 'clarinete', name: 'Clarinete en Si♭', category: 'Vientos madera', notation: 'treble', notations: PITCHED_STAFF, range: [50, 94], transpose: 2, synth: 'reed', color: '#22d3ee' },
  { key: 'oboe', name: 'Oboe', category: 'Vientos madera', notation: 'treble', notations: PITCHED_STAFF, range: [58, 91], synth: 'reed', color: '#06b6d4' },
  { key: 'fagot', name: 'Fagot', category: 'Vientos madera', notation: 'bass', notations: ['bass'], range: [34, 75], synth: 'reed', color: '#0891b2' },
  { key: 'saxo_alto', name: 'Saxo alto en Mi♭', category: 'Vientos madera', notation: 'treble', notations: PITCHED_STAFF, range: [49, 81], transpose: 9, synth: 'reed', color: '#2dd4bf' },
  { key: 'saxo_tenor', name: 'Saxo tenor en Si♭', category: 'Vientos madera', notation: 'treble', notations: PITCHED_STAFF, range: [44, 76], transpose: 14, synth: 'reed', color: '#14b8a6' },
  { key: 'armonica', name: 'Armónica', category: 'Vientos madera', notation: 'treble', notations: PITCHED_STAFF, range: [60, 96], synth: 'accordion', color: '#5eead4' },

  // Vientos metal
  { key: 'trompeta', name: 'Trompeta en Si♭', category: 'Vientos metal', notation: 'treble', notations: PITCHED_STAFF, range: [52, 82], transpose: 2, synth: 'brass', color: '#f97316' },
  { key: 'corno', name: 'Corno francés en Fa', category: 'Vientos metal', notation: 'treble', notations: PITCHED_STAFF, range: [34, 77], transpose: 7, synth: 'brass', color: '#ea580c' },
  { key: 'trombon', name: 'Trombón', category: 'Vientos metal', notation: 'bass', notations: ['bass'], range: [40, 72], synth: 'brass', color: '#c2410c' },
  { key: 'tuba', name: 'Tuba', category: 'Vientos metal', notation: 'bass', notations: ['bass'], range: [28, 58], synth: 'brass', color: '#9a3412' },

  // Voces
  { key: 'voz_soprano', name: 'Voz soprano', category: 'Voces', notation: 'treble', notations: PITCHED_STAFF, range: [60, 84], synth: 'voice', color: '#f472b6' },
  { key: 'voz_contralto', name: 'Voz contralto', category: 'Voces', notation: 'treble', notations: PITCHED_STAFF, range: [53, 77], synth: 'voice', color: '#ec4899' },
  { key: 'voz_tenor', name: 'Voz tenor', category: 'Voces', notation: 'treble', notations: ['treble', 'bass'], range: [48, 72], writtenOctave: 12, synth: 'voice', color: '#db2777' },
  { key: 'voz_baritono', name: 'Voz barítono', category: 'Voces', notation: 'bass', notations: ['bass'], range: [43, 67], synth: 'voice', color: '#be185d' },
  { key: 'voz_bajo', name: 'Voz bajo', category: 'Voces', notation: 'bass', notations: ['bass'], range: [40, 64], synth: 'voice', color: '#9d174d' },

  // Andinos
  { key: 'quena', name: 'Quena', category: 'Andinos', notation: 'treble', notations: PITCHED_STAFF, range: [67, 93], synth: 'flute', color: '#38bdf8' },
  { key: 'quenacho', name: 'Quenacho', category: 'Andinos', notation: 'treble', notations: PITCHED_STAFF, range: [55, 81], synth: 'flute', color: '#0ea5e9' },
  { key: 'zampona', name: 'Zampoña (siku)', category: 'Andinos', notation: 'treble', notations: PITCHED_STAFF, range: [57, 88], synth: 'flute', color: '#22d3ee' },
  { key: 'pinkillo', name: 'Pinkillo', category: 'Andinos', notation: 'treble', notations: PITCHED_STAFF, range: [67, 91], synth: 'flute', color: '#67e8f9' },
  { key: 'tarka', name: 'Tarka', category: 'Andinos', notation: 'treble', notations: PITCHED_STAFF, range: [57, 81], synth: 'reed', color: '#7dd3fc' },
  { key: 'charango', name: 'Charango', category: 'Andinos', notation: 'tab', notations: pluckedNotations, range: [67, 88], tuning: CHARANGO, synth: 'pluck', color: '#4ade80' },
  { key: 'ronroco', name: 'Ronroco', category: 'Andinos', notation: 'tab', notations: pluckedNotations, range: [62, 83], tuning: RONROCO, synth: 'nylon', color: '#22c55e' },
  { key: 'bombo_leguero', name: 'Bombo legüero', category: 'Andinos', notation: 'percussion', notations: ['percussion', 'percussion1'], pieces: BOMBO_LEGUERO, synth: 'drums', color: '#fb923c' },
  { key: 'tinya', name: 'Tinya', category: 'Andinos', notation: 'percussion1', notations: ['percussion1'], pieces: single([{ key: 'tinya_golpe', label: 'Golpe', head: 'normal', sound: 'tom', tune: 180 }, { key: 'tinya_aro', label: 'Aro', head: 'x', sound: 'rim' }]), synth: 'drums', color: '#f97316' },
  { key: 'wankara', name: 'Wankara', category: 'Andinos', notation: 'percussion1', notations: ['percussion1'], pieces: single([{ key: 'wankara_golpe', label: 'Golpe', head: 'normal', sound: 'kick' }, { key: 'wankara_aro', label: 'Aro', head: 'x', sound: 'rim' }]), synth: 'drums', color: '#fdba74' },
  { key: 'chajchas', name: 'Chajchas (pezuñas)', category: 'Andinos', notation: 'percussion1', notations: ['percussion1'], pieces: single([{ key: 'chajcha', label: 'Sacudida', head: 'x', sound: 'shaker' }]), synth: 'drums', color: '#fed7aa' },

  // Latinos
  { key: 'timbales_latinos', name: 'Timbales latinos', category: 'Latinos', notation: 'percussion', notations: ['percussion'], pieces: TIMBALES, synth: 'drums', color: '#f43f5e' },
  { key: 'congas', name: 'Congas', category: 'Latinos', notation: 'percussion', notations: ['percussion'], pieces: CONGAS, synth: 'drums', color: '#e11d48' },
  { key: 'bongo', name: 'Bongó', category: 'Latinos', notation: 'percussion', notations: ['percussion'], pieces: BONGO, synth: 'drums', color: '#be123c' },
  { key: 'cajon', name: 'Cajón peruano', category: 'Latinos', notation: 'percussion', notations: ['percussion', 'percussion1'], pieces: CAJON, synth: 'drums', color: '#fda4af' },
  { key: 'maracas', name: 'Maracas', category: 'Latinos', notation: 'percussion1', notations: ['percussion1'], pieces: single([{ key: 'maraca', label: 'Sacudida', head: 'x', sound: 'shaker' }]), synth: 'drums', color: '#fecdd3' },
  { key: 'claves', name: 'Claves', category: 'Latinos', notation: 'percussion1', notations: ['percussion1'], pieces: single([{ key: 'clave', label: 'Golpe', head: 'normal', sound: 'wood' }]), synth: 'drums', color: '#ffe4e6' },
  { key: 'guiro', name: 'Güiro', category: 'Latinos', notation: 'percussion1', notations: ['percussion1'], pieces: single([{ key: 'guiro_largo', label: 'Raspado largo', head: 'normal', sound: 'guiro' }, { key: 'guiro_corto', label: 'Raspado corto', head: 'x', sound: 'guiro' }]), synth: 'drums', color: '#fb7185' },
  { key: 'cencerro', name: 'Cencerro', category: 'Latinos', notation: 'percussion1', notations: ['percussion1'], pieces: single([{ key: 'cencerro_golpe', label: 'Golpe', head: 'triangle', sound: 'cowbell' }]), synth: 'drums', color: '#f9a8d4' },
  { key: 'cuatro', name: 'Cuatro venezolano', category: 'Latinos', notation: 'tab', notations: pluckedNotations, range: [57, 83], tuning: CUATRO, synth: 'nylon', color: '#86efac' }
]

export const SCORE_INSTRUMENT_KEYS = new Set(SCORE_INSTRUMENTS.map((i) => i.key))

export const scoreInstrument = (key: string): ScoreInstrument =>
  SCORE_INSTRUMENTS.find((i) => i.key === key) ?? SCORE_INSTRUMENTS.find((i) => i.key === 'piano')!

export const NOTATION_LABELS: Record<Notation, string> = {
  treble: 'Pentagrama (clave de sol)',
  bass: 'Pentagrama (clave de fa)',
  alto: 'Pentagrama (clave de do)',
  grand: 'Sistema de piano (sol + fa)',
  percussion: 'Pentagrama de percusión',
  percussion1: 'Percusión de una línea',
  tab: 'Tablatura',
  slash: 'Rítmica (barras)'
}
