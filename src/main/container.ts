import { DEFAULT_INSTRUMENTS } from '@shared/domain/instruments'
import type { IDatabase } from './db/Database'
import { BeatmapRepository } from './repositories/BeatmapRepository'
import { BeatmapVersionRepository } from './repositories/BeatmapVersionRepository'
import { InstrumentRepository } from './repositories/InstrumentRepository'
import { SongRepository } from './repositories/SongRepository'
import { AudioStorage } from './services/AudioStorage'
import { BeatmapService } from './services/BeatmapService'
import { SongService } from './services/SongService'

export interface Services {
  db: IDatabase
  songs: SongService
  beatmaps: BeatmapService
  instruments: InstrumentRepository
}

/** Composición de dependencias (un solo lugar donde se crean los objetos). */
export async function createServices(db: IDatabase, dataDir: string): Promise<Services> {
  const songRepo = new SongRepository(db)
  const instruments = new InstrumentRepository(db)
  await instruments.upsertMany(DEFAULT_INSTRUMENTS)
  return {
    db,
    instruments,
    songs: new SongService(songRepo, new AudioStorage(dataDir)),
    beatmaps: new BeatmapService(new BeatmapRepository(db), new BeatmapVersionRepository(db), songRepo, instruments)
  }
}
