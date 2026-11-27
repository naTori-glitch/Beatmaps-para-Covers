import type { ValidationError } from './domain/BeatmapValidator'
import type {
  AnalysisResult,
  BeatmapData,
  BeatmapSummary,
  Instrument,
  SongData,
  VersionSummary
} from './domain/types'

export type SaveResult = { ok: true; beatmap: BeatmapData } | { ok: false; errors: ValidationError[] }

export interface ImportResult {
  song: SongData
  duplicate: boolean
}

export interface AppInfo {
  version: string
  database: 'pglite' | 'postgres'
  dataDir: string
}

/** API que el preload expone en `window.api`. Todas las llamadas pasan por IPC al proceso main. */
export interface BeatmapsApi {
  appInfo(): Promise<AppInfo>
  listSongs(): Promise<SongData[]>
  /** Abre el diálogo del sistema; null si el usuario cancela. */
  importSong(): Promise<ImportResult | null>
  readSongAudio(songId: string): Promise<Uint8Array>
  updateSongAnalysis(songId: string, analysis: AnalysisResult, durationMs: number): Promise<SongData>
  updateSong(songId: string, patch: { title?: string; artist?: string | null }): Promise<SongData>
  deleteSong(songId: string): Promise<void>

  listBeatmaps(songId: string): Promise<BeatmapSummary[]>
  createBeatmap(songId: string, name: string): Promise<BeatmapData>
  getBeatmap(beatmapId: string): Promise<BeatmapData>
  saveBeatmap(data: BeatmapData): Promise<SaveResult>
  deleteBeatmap(beatmapId: string): Promise<void>
  saveVersion(beatmapId: string, note: string): Promise<VersionSummary>
  listVersions(beatmapId: string): Promise<VersionSummary[]>
  restoreVersion(versionId: string): Promise<BeatmapData>
  /** Guarda el JSON con el diálogo del sistema; devuelve la ruta o null. */
  exportBeatmap(beatmapId: string): Promise<string | null>

  listInstruments(): Promise<Instrument[]>
}

export const IPC_CHANNELS = [
  'appInfo',
  'listSongs',
  'importSong',
  'readSongAudio',
  'updateSongAnalysis',
  'updateSong',
  'deleteSong',
  'listBeatmaps',
  'createBeatmap',
  'getBeatmap',
  'saveBeatmap',
  'deleteBeatmap',
  'saveVersion',
  'listVersions',
  'restoreVersion',
  'exportBeatmap',
  'listInstruments'
] as const satisfies readonly (keyof BeatmapsApi)[]

export const channel = (name: keyof BeatmapsApi): string => `api:${name}`
