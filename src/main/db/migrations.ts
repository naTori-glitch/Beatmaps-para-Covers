import type { IDatabase } from './Database'

interface Migration {
  version: number
  name: string
  sql: string
}

/**
 * Esquema híbrido: columnas relacionales para lo que se filtra o relaciona,
 * JSONB para lo anidado (timing, marcadores, análisis).
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'esquema inicial',
    sql: `
      CREATE TABLE users (
        id           TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE songs (
        id          TEXT PRIMARY KEY,
        owner_id    TEXT NOT NULL REFERENCES users(id),
        title       TEXT NOT NULL,
        artist      TEXT,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        tags        TEXT[] NOT NULL DEFAULT '{}',
        audio       JSONB NOT NULL,
        analysis    JSONB,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX songs_audio_sha256 ON songs ((audio->>'sha256'));
      CREATE INDEX songs_owner_created ON songs (owner_id, created_at DESC);

      CREATE TABLE beatmaps (
        id             TEXT PRIMARY KEY,
        song_id        TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
        owner_id       TEXT NOT NULL REFERENCES users(id),
        name           TEXT NOT NULL,
        schema_version INTEGER NOT NULL,
        data           JSONB NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX beatmaps_song ON beatmaps (song_id, owner_id);
      CREATE INDEX beatmaps_data_gin ON beatmaps USING GIN (data jsonb_path_ops);

      CREATE TABLE beatmap_versions (
        id             TEXT PRIMARY KEY,
        beatmap_id     TEXT NOT NULL REFERENCES beatmaps(id) ON DELETE CASCADE,
        version_number INTEGER NOT NULL,
        note           TEXT NOT NULL DEFAULT '',
        snapshot       JSONB NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (beatmap_id, version_number)
      );

      CREATE TABLE instruments (
        key    TEXT PRIMARY KEY,
        name   TEXT NOT NULL,
        family TEXT NOT NULL,
        origin TEXT NOT NULL,
        color  TEXT NOT NULL
      );

      INSERT INTO users (id, display_name) VALUES ('local', 'Usuario local');
    `
  }
]

export class Migrator {
  constructor(private readonly db: IDatabase) {}

  async migrate(): Promise<number[]> {
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    INTEGER PRIMARY KEY,
        name       TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`)
    const done = new Set(
      (await this.db.query<{ version: number }>('SELECT version FROM schema_migrations')).map((r) => r.version)
    )
    const applied: number[] = []
    for (const m of MIGRATIONS) {
      if (done.has(m.version)) continue
      await this.db.transaction(async (tx) => {
        await tx.exec(m.sql)
        await tx.query('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [m.version, m.name])
      })
      applied.push(m.version)
    }
    return applied
  }
}
