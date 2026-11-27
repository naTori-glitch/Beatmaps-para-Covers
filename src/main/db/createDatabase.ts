import { join } from 'node:path'
import type { IDatabase } from './Database'
import { Migrator } from './migrations'
import { PgliteDatabase } from './PgliteDatabase'
import { PgServerDatabase } from './PgServerDatabase'

/**
 * Con DATABASE_URL usa un servidor PostgreSQL; si no, PostgreSQL embebido en la carpeta de datos.
 * En ambos casos aplica las migraciones pendientes.
 */
export async function createDatabase(dataDir: string | null, databaseUrl = process.env.DATABASE_URL): Promise<IDatabase> {
  const db = databaseUrl
    ? await PgServerDatabase.open(databaseUrl)
    : await PgliteDatabase.open(dataDir ? join(dataDir, 'pgdata') : undefined)
  await new Migrator(db).migrate()
  return db
}
