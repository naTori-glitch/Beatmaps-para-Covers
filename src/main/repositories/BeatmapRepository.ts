import type { BeatmapData, BeatmapSummary, MarkerType } from '@shared/domain/types'
import type { IDatabase } from '../db/Database'
import { iso, json, LOCAL_USER } from './rows'

interface BeatmapRow {
  id: string
  song_id: string
  name: string
  data: unknown
  created_at: unknown
  updated_at: unknown
}

interface SummaryRow {
  id: string
  song_id: string
  name: string
  marker_count: number
  bpm: number
  updated_at: unknown
}

/** El documento completo va en `data` (JSONB); id, nombre y fechas también como columnas. */
const toDocument = (b: BeatmapData): string => {
  const { createdAt: _c, updatedAt: _u, ...rest } = b
  return JSON.stringify(rest)
}

const toBeatmap = (r: BeatmapRow): BeatmapData => ({
  ...json<BeatmapData>(r.data),
  id: r.id,
  songId: r.song_id,
  name: r.name,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at)
})

export class BeatmapRepository {
  constructor(private readonly db: IDatabase) {}

  async listBySong(songId: string): Promise<BeatmapSummary[]> {
    const rows = await this.db.query<SummaryRow>(
      `SELECT id, song_id, name,
              jsonb_array_length(data->'markers')::int AS marker_count,
              (data->'timingPoints'->0->>'bpm')::float8 AS bpm,
              updated_at
       FROM beatmaps WHERE song_id = $1 ORDER BY updated_at DESC`,
      [songId]
    )
    return rows.map((r) => ({
      id: r.id,
      songId: r.song_id,
      name: r.name,
      markerCount: Number(r.marker_count),
      bpm: Number(r.bpm),
      updatedAt: iso(r.updated_at)
    }))
  }

  async get(id: string): Promise<BeatmapData | null> {
    const [row] = await this.db.query<BeatmapRow>('SELECT * FROM beatmaps WHERE id = $1', [id])
    return row ? toBeatmap(row) : null
  }

  async insert(data: BeatmapData): Promise<BeatmapData> {
    const [row] = await this.db.query<BeatmapRow>(
      `INSERT INTO beatmaps (id, song_id, owner_id, name, schema_version, data)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb) RETURNING *`,
      [data.id, data.songId, LOCAL_USER, data.name, data.schemaVersion, toDocument(data)]
    )
    return toBeatmap(row)
  }

  async update(data: BeatmapData): Promise<BeatmapData | null> {
    const [row] = await this.db.query<BeatmapRow>(
      `UPDATE beatmaps SET name = $2, schema_version = $3, data = $4::jsonb, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [data.id, data.name, data.schemaVersion, toDocument(data)]
    )
    return row ? toBeatmap(row) : null
  }

  async delete(id: string): Promise<void> {
    await this.db.query('DELETE FROM beatmaps WHERE id = $1', [id])
  }

  /** Consulta por contenido JSONB (usa el índice GIN): p. ej. todos los solos de quena. */
  async findByMarker(type: MarkerType, instrument?: string): Promise<BeatmapSummary[]> {
    const filter = { markers: [instrument ? { type, instrument } : { type }] }
    const rows = await this.db.query<SummaryRow>(
      `SELECT id, song_id, name,
              jsonb_array_length(data->'markers')::int AS marker_count,
              (data->'timingPoints'->0->>'bpm')::float8 AS bpm,
              updated_at
       FROM beatmaps WHERE data @> $1::jsonb ORDER BY updated_at DESC`,
      [JSON.stringify(filter)]
    )
    return rows.map((r) => ({
      id: r.id,
      songId: r.song_id,
      name: r.name,
      markerCount: Number(r.marker_count),
      bpm: Number(r.bpm),
      updatedAt: iso(r.updated_at)
    }))
  }
}
