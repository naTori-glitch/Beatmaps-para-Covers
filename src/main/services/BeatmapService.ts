import { Beatmap } from '@shared/domain/Beatmap'
import { BeatmapValidator } from '@shared/domain/BeatmapValidator'
import type { BeatmapData, BeatmapSummary, VersionSummary } from '@shared/domain/types'
import type { SaveResult } from '@shared/ipc'
import type { BeatmapRepository } from '../repositories/BeatmapRepository'
import type { BeatmapVersionRepository } from '../repositories/BeatmapVersionRepository'
import type { InstrumentRepository } from '../repositories/InstrumentRepository'
import type { SongRepository } from '../repositories/SongRepository'

export class BeatmapService {
  constructor(
    private readonly beatmaps: BeatmapRepository,
    private readonly versions: BeatmapVersionRepository,
    private readonly songs: SongRepository,
    private readonly instruments: InstrumentRepository
  ) {}

  listBySong(songId: string): Promise<BeatmapSummary[]> {
    return this.beatmaps.listBySong(songId)
  }

  async get(id: string): Promise<BeatmapData> {
    const data = await this.beatmaps.get(id)
    if (!data) throw new Error('Beatmap no encontrado')
    return data
  }

  /** Crea un beatmap con el BPM y el inicio que detectó el análisis. */
  async create(songId: string, name: string): Promise<BeatmapData> {
    const song = await this.songs.get(songId)
    if (!song) throw new Error('Canción no encontrada')
    const beatmap = Beatmap.createDefault(songId, name.trim() || 'Nuevo beatmap', song.analysis)
    return this.beatmaps.insert(beatmap.toData())
  }

  async save(data: BeatmapData): Promise<SaveResult> {
    const song = await this.songs.get(data.songId)
    if (!song) throw new Error('Canción no encontrada')
    const keys = new Set((await this.instruments.list()).map((i) => i.key))
    const errors = new BeatmapValidator(keys).validate(data, song.durationMs)
    if (errors.length > 0) return { ok: false, errors }
    const saved = await this.beatmaps.update(data)
    if (!saved) throw new Error('Beatmap no encontrado')
    return { ok: true, beatmap: saved }
  }

  async delete(id: string): Promise<void> {
    await this.beatmaps.delete(id)
  }

  async saveVersion(id: string, note: string): Promise<VersionSummary> {
    const current = await this.get(id)
    return this.versions.create(id, note.trim(), current)
  }

  listVersions(id: string): Promise<VersionSummary[]> {
    return this.versions.list(id)
  }

  /** Vuelve a una versión anterior. Antes guarda el estado actual como versión, para no perderlo. */
  async restoreVersion(versionId: string): Promise<BeatmapData> {
    const snapshot = await this.versions.getSnapshot(versionId)
    if (!snapshot) throw new Error('Versión no encontrada')
    await this.saveVersion(snapshot.id, 'Antes de restaurar')
    const restored = await this.beatmaps.update(snapshot)
    if (!restored) throw new Error('Beatmap no encontrado')
    return restored
  }

  async exportJson(id: string): Promise<string> {
    const data = await this.get(id)
    const song = await this.songs.get(data.songId)
    return JSON.stringify(
      { format: 'beatmaps-para-covers', song: song && { title: song.title, artist: song.artist, sha256: song.audio.sha256, durationMs: song.durationMs }, beatmap: data },
      null,
      2
    )
  }
}
