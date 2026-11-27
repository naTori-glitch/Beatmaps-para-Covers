import type { Instrument } from '@shared/domain/types'
import type { IDatabase } from '../db/Database'

export class InstrumentRepository {
  constructor(private readonly db: IDatabase) {}

  async list(): Promise<Instrument[]> {
    return this.db.query<Instrument>(
      `SELECT key, name, family, origin, color FROM instruments
       ORDER BY CASE origin WHEN 'andino' THEN 0 ELSE 1 END, name`
    )
  }

  /** Inserta o actualiza el catálogo (agregar un instrumento = agregar una fila). */
  async upsertMany(instruments: Instrument[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const i of instruments) {
        await tx.query(
          `INSERT INTO instruments (key, name, family, origin, color) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (key) DO UPDATE SET name = EXCLUDED.name, family = EXCLUDED.family,
             origin = EXCLUDED.origin, color = EXCLUDED.color`,
          [i.key, i.name, i.family, i.origin, i.color]
        )
      }
    })
  }
}
