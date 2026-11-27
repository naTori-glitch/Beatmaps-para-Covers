import pg from 'pg'
import type { IDatabase, Queryable } from './Database'

/** Servidor PostgreSQL (local o remoto) a partir de DATABASE_URL. */
export class PgServerDatabase implements IDatabase {
  readonly kind = 'postgres' as const

  private constructor(private readonly pool: pg.Pool) {}

  static async open(connectionString: string): Promise<PgServerDatabase> {
    const pool = new pg.Pool({ connectionString, max: 5 })
    await pool.query('SELECT 1')
    return new PgServerDatabase(pool)
  }

  async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.pool.query(sql, params)
    return res.rows as T[]
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql)
  }

  async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const result = await fn({
        query: async <R>(sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows as R[],
        exec: async (sql: string) => {
          await client.query(sql)
        }
      })
      await client.query('COMMIT')
      return result
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
  }

  async close(): Promise<void> {
    await this.pool.end()
  }
}
