import type { PGlite, Transaction } from '@electric-sql/pglite'
import type { IDatabase, Queryable } from './Database'

/**
 * PostgreSQL embebido (compilado a WebAssembly). Es PostgreSQL real, con JSONB e índices GIN,
 * pero corre dentro de la app: el usuario no tiene que instalar nada.
 */
export class PgliteDatabase implements IDatabase {
  readonly kind = 'pglite' as const

  private constructor(private readonly db: PGlite) {}

  /** `dataDir` undefined = base en memoria (pruebas). */
  static async open(dataDir?: string): Promise<PgliteDatabase> {
    // import() dinámico: PGlite es un módulo ESM y el proceso main se compila a CommonJS.
    const { PGlite } = await import('@electric-sql/pglite')
    const db = new PGlite(dataDir)
    await db.waitReady
    return new PgliteDatabase(db)
  }

  async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.db.query<T>(sql, params)
    return res.rows
  }

  async exec(sql: string): Promise<void> {
    await this.db.exec(sql)
  }

  async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx: Transaction) =>
      fn({
        query: async <R>(sql: string, params: unknown[] = []) => (await tx.query<R>(sql, params)).rows,
        exec: async (sql: string) => {
          await tx.exec(sql)
        }
      })
    )
  }

  async close(): Promise<void> {
    await this.db.close()
  }
}
