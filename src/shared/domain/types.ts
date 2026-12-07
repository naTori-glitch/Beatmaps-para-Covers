/** Tipos de datos planos (lo que se guarda en PostgreSQL como JSONB y viaja por IPC). */
import type { ScoreData } from '../score/types'

export const SCHEMA_VERSION = 1

export type MarkerType =
  | 'intro'
  | 'estrofa'
  | 'precoro'
  | 'coro'
  | 'puente'
  | 'solo'
  | 'outro'
  | 'personalizado'

export const MARKER_TYPES: { type: MarkerType; label: string; color: string }[] = [
  { type: 'intro', label: 'Intro', color: '#8c8c9c' },
  { type: 'estrofa', label: 'Estrofa', color: '#5b8def' },
  { type: 'precoro', label: 'Pre-coro', color: '#b07cf0' },
  { type: 'coro', label: 'Coro', color: '#ff5d8f' },
  { type: 'puente', label: 'Puente', color: '#f5a524' },
  { type: 'solo', label: 'Solo', color: '#2dd4bf' },
  { type: 'outro', label: 'Outro', color: '#8c8c9c' },
  { type: 'personalizado', label: 'Personalizado', color: '#a3e635' }
]

/** Carril de la línea de tiempo: los solos pueden ir encima de una sección. */
export type Lane = 'secciones' | 'solos'
export const laneOf = (type: MarkerType): Lane => (type === 'solo' ? 'solos' : 'secciones')

export type InstrumentFamily = 'viento' | 'cuerda' | 'percusion' | 'voz' | 'teclado'

export interface Instrument {
  key: string
  name: string
  family: InstrumentFamily
  origin: 'andino' | 'general'
  color: string
}

export interface Marker {
  id: string
  type: MarkerType
  startMs: number
  endMs: number
  label: string
  instrument?: string
  announce: boolean
  announceText?: string
  /** El bot cuenta en voz alta los tiempos del compás ("uno, dos, tres, cuatro") justo antes de la sección. */
  countIn?: boolean
}

export interface TimingPoint {
  timeMs: number
  bpm: number
  beatsPerBar: number
}

export interface TimingConfig {
  /** Duración de la cuenta regresiva antes del inicio (5 s). */
  leadInMs: number
  /** Instante en que empieza la música real. El primer timing point siempre está aquí. */
  songStartMs: number
  /** Corrimiento fino del metrónomo respecto al audio. */
  offsetMs: number
  bpmSource: 'auto' | 'manual'
}

export type ClickSound = 'electronico' | 'suave' | 'madera' | 'cencerro' | 'baqueta' | 'campana'

export const CLICK_SOUNDS: { sound: ClickSound; label: string }[] = [
  { sound: 'electronico', label: 'Electrónico' },
  { sound: 'suave', label: 'Beep suave' },
  { sound: 'madera', label: 'Bloque de madera' },
  { sound: 'cencerro', label: 'Cencerro' },
  { sound: 'baqueta', label: 'Baqueta (aro)' },
  { sound: 'campana', label: 'Campana' }
]

/** Volumen máximo del metrónomo: 3 = 300 %. */
export const MAX_METRONOME_VOLUME = 3

export interface MetronomeSettings {
  enabled: boolean
  /** 0 a 3 (0 % a 300 %). */
  volume: number
  /** Tipo de sonido del tic. Los beatmaps antiguos no lo tienen: se usa "electronico". */
  sound?: ClickSound
  /** 1 = negras, 2 = corcheas, 4 = semicorcheas. */
  subdivision: 1 | 2 | 4
}

export interface BeatmapData {
  id: string
  schemaVersion: number
  songId: string
  name: string
  timing: TimingConfig
  timingPoints: TimingPoint[]
  metronome: MetronomeSettings
  markers: Marker[]
  /** Partitura (pistas de instrumentos con sus notas). Los beatmaps antiguos no la tienen. */
  score?: ScoreData
  createdAt?: string
  updatedAt?: string
}

export interface BeatmapSummary {
  id: string
  songId: string
  name: string
  markerCount: number
  bpm: number
  updatedAt: string
}

export interface AnalysisResult {
  bpm: number
  confidence: number
  candidates: number[]
  /** Primer pulso fuerte detectado: sugerencia para el inicio de la canción. */
  firstBeatMs: number
}

export interface SongAnalysis extends AnalysisResult {
  status: 'done'
  analyzedAt: string
}

export interface SongData {
  id: string
  title: string
  artist: string | null
  durationMs: number
  tags: string[]
  audio: { fileKey: string; format: string; sha256: string; originalName: string; sizeBytes: number }
  analysis: SongAnalysis | null
  createdAt: string
  updatedAt: string
}

export interface VersionSummary {
  id: string
  beatmapId: string
  versionNumber: number
  note: string
  createdAt: string
}
