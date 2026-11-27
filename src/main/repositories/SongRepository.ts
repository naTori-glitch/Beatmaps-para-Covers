import type { SongAnalysis, SongData } from '@shared/domain/types'
import type { IDatabase } from '../db/Database'
import { iso, json, LOCAL_USER } from './rows'

interface SongRow {
  id: string
  title: string
  artist: string | null
  duration_ms: number
  tags: string[]
  audio: unknown
  analysis: unknown
  created_at: unknown
  updated_at: unknown
}

const toSong = (r: SongRow): SongData => ({
  id: r.id,
  title: r.title,
  artist: r.artist,
  durationMs: r.duration_ms,
  tags: r.tags ?? [],
  audio: json(r.audio),
  analysis: r.analysis ? json<SongAnalysis>(r.analysis) : null,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at)
})

export class SongRepository {
  constructor(private readonly db: IDatabase) {}

  async list(): Promise<SongData[]> {
    const rows = await this.db.query<SongRow>('SELECT * FROM songs WHERE owner_id = $1 ORDER BY created_at DESC', [LOCAL_USER])
    return rows.map(toSong)
  }

  async get(id: string): Promise<SongData | null> {
    const [row] = await this.db.query<SongRow>('SELECT * FROM songs WHERE id = $1', [id])
    return row ? toSong(row) : null
  }

  async findBySha(sha256: string): Promise<SongData | null> {
    const [row] = await this.db.query<SongRow>(`SELECT * FROM songs WHERE audio->>'sha256' = $1`, [sha256])
    return row ? toSong(row) : null
  }

  async insert(song: Omit<SongData, 'createdAt' | 'updatedAt'>): Promise<SongData> {
    const [row] = await this.db.query<SongRow>(
      `INSERT INTO songs (id, owner_id, title, artist, duration_ms, tags, audio, analysis)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb) RETURNING *`,
      [
        song.id,
        LOCAL_USER,
        song.title,
        song.artist,
        song.durationMs,
        song.tags,
        JSON.stringify(song.audio),
        song.analysis ? JSON.stringify(song.analysis) : null
      ]
    )
    return toSong(row)
  }

  async updateMetadata(id: string, patch: { title?: string; artist?: string | null; tags?: string[] }): Promise<SongData | null> {
    const [row] = await this.db.query<SongRow>(
      `UPDATE songs SET title = COALESCE($2, title), artist = CASE WHEN $3::boolean THEN $4 ELSE artist END,
              tags = COALESCE($5, tags), updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, patch.title ?? null, patch.artist !== undefined, patch.artist ?? null, patch.tags ?? null]
    )
    return row ? toSong(row) : null
  }

  async updateAnalysis(id: string, analysis: SongAnalysis, durationMs: number): Promise<SongData | null> {
    const [row] = await this.db.query<SongRow>(
      `UPDATE songs SET analysis = $2::jsonb, duration_ms = $3, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, JSON.stringify(analysis), Math.round(durationMs)]
    )
    return row ? toSong(row) : null
  }

  async delete(id: string): Promise<void> {
    await this.db.query('DELETE FROM songs WHERE id = $1', [id])
  }
}
