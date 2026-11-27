import { newId } from '@shared/domain/ids'
import type { BeatmapData, VersionSummary } from '@shared/domain/types'
import type { IDatabase } from '../db/Database'
import { iso, json } from './rows'

interface VersionRow {
  id: string
  beatmap_id: string
  version_number: number
  note: string
  snapshot?: unknown
  created_at: unknown
}

const toSummary = (r: VersionRow): VersionSummary => ({
  id: r.id,
  beatmapId: r.beatmap_id,
  versionNumber: r.version_number,
  note: r.note,
  createdAt: iso(r.created_at)
})

export class BeatmapVersionRepository {
  constructor(private readonly db: IDatabase) {}

  async create(beatmapId: string, note: string, snapshot: BeatmapData): Promise<VersionSummary> {
    return this.db.transaction(async (tx) => {
      const [{ next }] = await tx.query<{ next: number }>(
        'SELECT COALESCE(MAX(version_number), 0) + 1 AS next FROM beatmap_versions WHERE beatmap_id = $1',
        [beatmapId]
      )
      const [row] = await tx.query<VersionRow>(
        `INSERT INTO beatmap_versions (id, beatmap_id, version_number, note, snapshot)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         RETURNING id, beatmap_id, version_number, note, created_at`,
        [newId('bmv'), beatmapId, Number(next), note, JSON.stringify(snapshot)]
      )
      return toSummary(row)
    })
  }

  async list(beatmapId: string): Promise<VersionSummary[]> {
    const rows = await this.db.query<VersionRow>(
      `SELECT id, beatmap_id, version_number, note, created_at FROM beatmap_versions
       WHERE beatmap_id = $1 ORDER BY version_number DESC`,
      [beatmapId]
    )
    return rows.map(toSummary)
  }

  async getSnapshot(versionId: string): Promise<BeatmapData | null> {
    const [row] = await this.db.query<VersionRow>('SELECT snapshot FROM beatmap_versions WHERE id = $1', [versionId])
    return row ? json<BeatmapData>(row.snapshot) : null
  }
}
