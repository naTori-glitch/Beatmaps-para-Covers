import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Beatmap } from '@shared/domain/Beatmap'
import { createServices, type Services } from '../../src/main/container'
import { createDatabase } from '../../src/main/db/createDatabase'
import { Migrator } from '../../src/main/db/migrations'
import { BeatmapRepository } from '../../src/main/repositories/BeatmapRepository'
import { parseFileName } from '../../src/main/services/SongService'
import { encodeWav, synthClicks } from '../helpers/synth'

let dir: string
let s: Services
let wavPath: string

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'bpc-test-'))
  // Base en memoria (mismo PostgreSQL que la app, sin tocar disco).
  const db = await createDatabase(null, '')
  s = await createServices(db, dir)
  const { samples, sampleRate } = synthClicks({ bpm: 100, startMs: 1000, durationS: 8 })
  wavPath = join(dir, 'Los Kjarkas - Llorando se fue.wav')
  await writeFile(wavPath, encodeWav(samples, sampleRate))
})

afterAll(async () => {
  await s?.db.close()
  await rm(dir, { recursive: true, force: true })
})

describe('PostgreSQL + JSONB', () => {
  it('las migraciones son idempotentes', async () => {
    expect(await new Migrator(s.db).migrate()).toEqual([])
  })

  it('carga el catálogo con instrumentos andinos primero', async () => {
    const list = await s.instruments.list()
    expect(list[0].origin).toBe('andino')
    expect(list.map((i) => i.key)).toEqual(expect.arrayContaining(['quena', 'zampona', 'charango', 'bombo']))
  })

  it('importa una canción, detecta duplicados y guarda el análisis', async () => {
    const first = await s.songs.importFile(wavPath)
    expect(first.duplicate).toBe(false)
    expect(first.song).toMatchObject({ title: 'Llorando se fue', artist: 'Los Kjarkas', durationMs: 0 })
    const again = await s.songs.importFile(wavPath)
    expect(again).toMatchObject({ duplicate: true, song: { id: first.song.id } })

    const updated = await s.songs.updateAnalysis(first.song.id, { bpm: 100, confidence: 0.8, candidates: [100, 50], firstBeatMs: 1000 }, 8000)
    expect(updated.analysis).toMatchObject({ bpm: 100, status: 'done' })
    expect((await s.songs.readAudio(first.song.id)).length).toBeGreaterThan(1000)
  })

  it('crea, valida, guarda y versiona beatmaps; consulta por contenido JSONB', async () => {
    const [song] = await s.songs.list()
    const created = await s.beatmaps.create(song.id, 'Versión principal')
    expect(created.timing.songStartMs).toBe(1000)
    expect(created.timingPoints[0].bpm).toBe(100)

    const invalid = Beatmap.fromData(created).addMarker({ type: 'solo', startMs: 2000, endMs: 3000, label: 'Solo', announce: true })
    const bad = await s.beatmaps.save(invalid.toData())
    expect(bad.ok).toBe(false)

    const edited = Beatmap.fromData(created)
      .addMarker({ type: 'coro', startMs: 1000, endMs: 5000, label: 'Coro', announce: true })
      .addMarker({ type: 'solo', startMs: 2000, endMs: 4000, label: 'Solo de quena', instrument: 'quena', announce: true })
    const saved = await s.beatmaps.save(edited.toData())
    expect(saved.ok).toBe(true)

    const v1 = await s.beatmaps.saveVersion(created.id, 'Primera versión')
    expect(v1.versionNumber).toBe(1)
    await s.beatmaps.save(Beatmap.fromData(edited.toData()).setBpm(50).toData())
    const restored = await s.beatmaps.restoreVersion(v1.id)
    expect(restored.timingPoints[0].bpm).toBe(100)
    expect((await s.beatmaps.listVersions(created.id)).map((v) => v.versionNumber)).toEqual([2, 1])

    const repo = new BeatmapRepository(s.db)
    expect((await repo.findByMarker('solo', 'quena')).map((b) => b.id)).toEqual([created.id])
    expect(await repo.findByMarker('solo', 'charango')).toEqual([])
    const [summary] = await s.beatmaps.listBySong(song.id)
    expect(summary).toMatchObject({ markerCount: 2, bpm: 100 })
  })

  it('al borrar la canción se borran sus beatmaps', async () => {
    const [song] = await s.songs.list()
    await s.songs.delete(song.id)
    expect(await s.songs.list()).toEqual([])
    expect(await s.beatmaps.listBySong(song.id)).toEqual([])
  })
})

describe('parseFileName', () => {
  it('separa artista y título', () => {
    expect(parseFileName('Savia Andina - El Minero.mp3')).toEqual({ artist: 'Savia Andina', title: 'El Minero' })
    expect(parseFileName('cover_final.wav')).toEqual({ artist: null, title: 'cover final' })
  })
})
