import { emptyScore } from '../score/Score'
import type { ScoreData } from '../score/types'
import { BeatGrid } from './BeatGrid'
import { newId } from './ids'
import {
  MAX_METRONOME_VOLUME,
  SCHEMA_VERSION,
  type AnalysisResult,
  type BeatmapData,
  type Marker,
  type MetronomeSettings,
  type TimingConfig,
  type TimingPoint
} from './types'

export const LEAD_IN_MS = 5000
export const MIN_BPM = 20
export const MAX_BPM = 500

const EMPTY_SCORE: ScoreData = Object.freeze({ tracks: [] }) as ScoreData

const clampBpm = (bpm: number): number => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm * 100) / 100))
const roundMs = (ms: number): number => Math.round(ms)

/**
 * Agregado principal del dominio. Es inmutable: cada método devuelve un Beatmap nuevo,
 * lo que permite deshacer/rehacer y que React detecte los cambios.
 */
export class Beatmap {
  private constructor(private readonly data: Readonly<BeatmapData>) {}

  static fromData(data: BeatmapData): Beatmap {
    return new Beatmap(structuredClone(data))
  }

  static createDefault(songId: string, name: string, analysis?: AnalysisResult | null): Beatmap {
    const songStartMs = roundMs(Math.max(0, analysis?.firstBeatMs ?? 0))
    const bpm = clampBpm(analysis?.bpm ?? 120)
    return new Beatmap({
      id: newId('bm'),
      schemaVersion: SCHEMA_VERSION,
      songId,
      name,
      timing: { leadInMs: LEAD_IN_MS, songStartMs, offsetMs: 0, bpmSource: analysis ? 'auto' : 'manual' },
      timingPoints: [{ timeMs: songStartMs, bpm, beatsPerBar: 4 }],
      metronome: { enabled: true, volume: 0.7, subdivision: 1, sound: 'electronico' },
      markers: []
    })
  }

  get id(): string { return this.data.id }
  get songId(): string { return this.data.songId }
  get name(): string { return this.data.name }
  get timing(): Readonly<TimingConfig> { return this.data.timing }
  get timingPoints(): readonly TimingPoint[] { return this.data.timingPoints }
  get metronome(): Readonly<MetronomeSettings> { return this.data.metronome }
  get markers(): readonly Marker[] { return this.data.markers }
  /** BPM del primer tramo (el que se muestra en la barra). */
  get bpm(): number { return this.data.timingPoints[0].bpm }
  get beatsPerBar(): number { return this.data.timingPoints[0].beatsPerBar }
  /** Modo de conteo del bot: "1-2-3" (3/4) o "1-2-3-4" (4/4). */
  get countMode(): string {
    return Array.from({ length: this.beatsPerBar }, (_, i) => i + 1).join('-')
  }

  /** Partitura del beatmap (vacía si aún no tiene). */
  get score(): Readonly<ScoreData> { return this.data.score ?? EMPTY_SCORE }

  /** Cambia la partitura con una operación pura (ver score/Score.ts). */
  updateScore(fn: (s: ScoreData) => ScoreData): Beatmap {
    return this.with({ score: fn(this.data.score ?? emptyScore()) })
  }

  marker(id: string): Marker | undefined {
    return this.data.markers.find((m) => m.id === id)
  }

  beatGrid(): BeatGrid {
    return new BeatGrid(this.data.timingPoints, this.data.timing.offsetMs)
  }

  toData(): BeatmapData {
    return structuredClone(this.data) as BeatmapData
  }

  private with(patch: Partial<BeatmapData>): Beatmap {
    return new Beatmap({ ...this.data, ...patch })
  }

  rename(name: string): Beatmap {
    return this.with({ name })
  }

  setBpm(bpm: number): Beatmap {
    const timingPoints = this.data.timingPoints.map((tp, i) => (i === 0 ? { ...tp, bpm: clampBpm(bpm) } : tp))
    return this.with({ timingPoints, timing: { ...this.data.timing, bpmSource: 'manual' } })
  }

  setBeatsPerBar(beatsPerBar: number): Beatmap {
    const n = Math.min(12, Math.max(1, Math.round(beatsPerBar)))
    const timingPoints = this.data.timingPoints.map((tp, i) => (i === 0 ? { ...tp, beatsPerBar: n } : tp))
    return this.with({ timingPoints })
  }

  /** Mueve el inicio de la canción; el primer timing point se mueve con él. */
  setSongStart(ms: number): Beatmap {
    const songStartMs = roundMs(Math.max(0, ms))
    const [first, ...rest] = this.data.timingPoints
    const later = rest.filter((tp) => tp.timeMs > songStartMs)
    return this.with({
      timing: { ...this.data.timing, songStartMs },
      timingPoints: [{ ...first, timeMs: songStartMs }, ...later]
    })
  }

  setOffset(ms: number): Beatmap {
    return this.with({ timing: { ...this.data.timing, offsetMs: roundMs(Math.max(-500, Math.min(500, ms))) } })
  }

  setMetronome(patch: Partial<MetronomeSettings>): Beatmap {
    const next = { ...this.data.metronome, ...patch }
    next.volume = Math.max(0, Math.min(MAX_METRONOME_VOLUME, Number.isFinite(next.volume) ? next.volume : 0.7))
    return this.with({ metronome: next })
  }

  /** Cambio de tempo a mitad de canción (RF-10). Reemplaza uno existente en el mismo instante. */
  addTempoChange(timeMs: number, bpm: number, beatsPerBar?: number): Beatmap {
    const t = roundMs(timeMs)
    if (t <= this.data.timing.songStartMs) return this.setBpm(bpm)
    const prev = this.beatGrid().beatsPerBarAt(t)
    const points = this.data.timingPoints.filter((tp) => tp.timeMs !== t)
    points.push({ timeMs: t, bpm: clampBpm(bpm), beatsPerBar: beatsPerBar ?? prev })
    points.sort((a, b) => a.timeMs - b.timeMs)
    return this.with({ timingPoints: points })
  }

  removeTempoChange(timeMs: number): Beatmap {
    const [first, ...rest] = this.data.timingPoints
    return this.with({ timingPoints: [first, ...rest.filter((tp) => tp.timeMs !== timeMs)] })
  }

  addMarker(marker: Omit<Marker, 'id'> & { id?: string }): Beatmap {
    const m: Marker = {
      ...marker,
      id: marker.id ?? newId('mk'),
      startMs: roundMs(marker.startMs),
      endMs: roundMs(Math.max(marker.startMs, marker.endMs))
    }
    const markers = [...this.data.markers, m].sort((a, b) => a.startMs - b.startMs)
    return this.with({ markers })
  }

  updateMarker(id: string, patch: Partial<Omit<Marker, 'id'>>): Beatmap {
    const markers = this.data.markers
      .map((m) => {
        if (m.id !== id) return m
        const next = { ...m, ...patch }
        next.startMs = roundMs(Math.max(0, next.startMs))
        next.endMs = roundMs(Math.max(next.startMs, next.endMs))
        if (next.type !== 'solo') delete next.instrument
        return next
      })
      .sort((a, b) => a.startMs - b.startMs)
    return this.with({ markers })
  }

  removeMarker(id: string): Beatmap {
    return this.with({ markers: this.data.markers.filter((m) => m.id !== id) })
  }
}
