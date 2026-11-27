export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>
  /** Varias sentencias SQL sin parámetros (migraciones). */
  exec(sql: string): Promise<void>
}

/** Abstracción común para PostgreSQL embebido (PGlite) y servidor (pg). */
export interface IDatabase extends Queryable {
  readonly kind: 'pglite' | 'postgres'
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>
  close(): Promise<void>
}
