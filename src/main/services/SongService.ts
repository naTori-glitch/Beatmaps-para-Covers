import { basename, extname } from 'node:path'
import { newId } from '@shared/domain/ids'
import type { AnalysisResult, SongData } from '@shared/domain/types'
import type { ImportResult } from '@shared/ipc'
import type { SongRepository } from '../repositories/SongRepository'
import type { AudioStorage } from './AudioStorage'

/** "Artista - Título.mp3" → { artist, title }. */
export function parseFileName(fileName: string): { title: string; artist: string | null } {
  const stem = basename(fileName, extname(fileName)).replace(/_/g, ' ').trim()
  const parts = stem.split(/\s+-\s+/)
  if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() }
  return { artist: null, title: stem }
}

export class SongService {
  constructor(
    private readonly songs: SongRepository,
    private readonly storage: AudioStorage
  ) {}

  list(): Promise<SongData[]> {
    return this.songs.list()
  }

  async importFile(filePath: string): Promise<ImportResult> {
    const stored = await this.storage.store(filePath)
    const existing = await this.songs.findBySha(stored.sha256)
    if (existing) return { song: existing, duplicate: true }
    const { title, artist } = parseFileName(stored.originalName)
    const song = await this.songs.insert({
      id: newId('song'),
      title,
      artist,
      durationMs: 0,
      tags: [],
      audio: stored,
      analysis: null
    })
    return { song, duplicate: false }
  }

  async readAudio(songId: string): Promise<Buffer> {
    const song = await this.require(songId)
    return this.storage.read(song.audio.fileKey)
  }

  async updateAnalysis(songId: string, result: AnalysisResult, durationMs: number): Promise<SongData> {
    const updated = await this.songs.updateAnalysis(
      songId,
      { ...result, status: 'done', analyzedAt: new Date().toISOString() },
      durationMs
    )
    if (!updated) throw new Error('Canción no encontrada')
    return updated
  }

  async update(songId: string, patch: { title?: string; artist?: string | null }): Promise<SongData> {
    if (patch.title !== undefined && !patch.title.trim()) throw new Error('El título no puede estar vacío')
    const updated = await this.songs.updateMetadata(songId, patch)
    if (!updated) throw new Error('Canción no encontrada')
    return updated
  }

  async delete(songId: string): Promise<void> {
    const song = await this.require(songId)
    await this.songs.delete(songId)
    await this.storage.remove(song.audio.fileKey)
  }

  private async require(songId: string): Promise<SongData> {
    const song = await this.songs.get(songId)
    if (!song) throw new Error('Canción no encontrada')
    return song
  }
}
