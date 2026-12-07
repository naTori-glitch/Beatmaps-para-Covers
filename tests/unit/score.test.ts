import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BeatGrid } from '@shared/domain/BeatGrid'
import { Beatmap } from '@shared/domain/Beatmap'
import { BeatmapValidator } from '@shared/domain/BeatmapValidator'
import { DEFAULT_INSTRUMENTS } from '@shared/domain/instruments'
import { cmd, CommandHistory } from '@shared/editor/commands'
import { SCORE_INSTRUMENTS, scoreInstrument } from '@shared/score/instruments'
import { bestString, fretOf, midiAtPosition, noteBeats, noteName, spell, staffPosition } from '@shared/score/music'
import { addNote, addTrack, removeNote, transposeTrack, updateNote } from '@shared/score/Score'
import { createServices } from '../../src/main/container'
import { createDatabase } from '../../src/main/db/createDatabase'
import { encodeWav, synthClicks } from '../helpers/synth'

describe('teoría musical', () => {
  it('nombra notas en español con sostenidos o bemoles', () => {
    expect(noteName(60)).toBe('Do4')
    expect(noteName(61)).toBe('Do♯4')
    expect(noteName(61, 'flat')).toBe('Re♭4')
    expect(noteName(69)).toBe('La4')
    expect(spell(70, 'flat')).toEqual({ letter: 6, acc: -1, octave: 4 })
  })

  it('ubica las notas en clave de sol, fa y do', () => {
    expect(staffPosition(64, 'treble')).toBe(0) // Mi4 = 1.ª línea
    expect(staffPosition(77, 'treble')).toBe(8) // Fa5 = 5.ª línea
    expect(staffPosition(60, 'treble')).toBe(-2) // Do central: 1.ª línea adicional abajo
    expect(staffPosition(43, 'bass')).toBe(0) // Sol2
    expect(staffPosition(57, 'bass')).toBe(8) // La3
    expect(staffPosition(60, 'alto')).toBe(4) // Do4 en la 3.ª línea de la clave de do
    expect(midiAtPosition(4, 'treble')).toBe(71) // Si4
    expect(midiAtPosition(4, 'treble', 1)).toBe(72) // Si#4
    expect(midiAtPosition(2, 'bass', -1)).toBe(46) // Si♭2
  })

  it('calcula duraciones con puntillo y tresillo', () => {
    expect(noteBeats({ value: 'q' })).toBe(1)
    expect(noteBeats({ value: 'h', dots: 1 })).toBe(3)
    expect(noteBeats({ value: '8', triplet: true })).toBeCloseTo(1 / 3)
    expect(noteBeats({ value: 'w', dots: 2 })).toBe(7)
  })

  it('elige cuerda y traste en tablatura', () => {
    const guitar = scoreInstrument('guitarra').tuning!
    expect(bestString(40, guitar)).toBe(5) // Mi grave al aire
    expect(fretOf({ pitch: 45 }, guitar)).toEqual({ string: 4, fret: 0 }) // La al aire
    expect(fretOf({ pitch: 67, string: 2 }, guitar)).toEqual({ string: 2, fret: 12 }) // cuerda pedida
    expect(fretOf({ pitch: 30 }, guitar)).toBeNull() // más grave que la guitarra
  })

  it('el catálogo tiene muchos instrumentos y cada uno es coherente', () => {
    expect(SCORE_INSTRUMENTS.length).toBeGreaterThanOrEqual(50)
    for (const key of ['bateria', 'guitarra', 'bajo', 'timpani', 'timbales_latinos', 'piano', 'quena', 'charango', 'cajon']) {
      expect(scoreInstrument(key).key).toBe(key)
    }
    for (const i of SCORE_INSTRUMENTS) {
      expect(i.notations).toContain(i.notation)
      if (i.notation === 'tab') expect(i.tuning?.length).toBeGreaterThan(0)
      if (i.notation.startsWith('percussion')) expect(i.pieces?.length).toBeGreaterThan(0)
    }
  })
})

describe('rejilla en pulsos', () => {
  it('convierte pulso ↔ tiempo, también con cambios de tempo', () => {
    const grid = new BeatGrid([
      { timeMs: 1000, bpm: 120, beatsPerBar: 4 },
      { timeMs: 3000, bpm: 60, beatsPerBar: 4 }
    ])
    expect(grid.timeAtBeat(0)).toBe(1000)
    expect(grid.timeAtBeat(1.5)).toBe(1750)
    expect(grid.timeAtBeat(4)).toBe(3000) // empieza el tramo a 60 BPM
    expect(grid.timeAtBeat(5.5)).toBe(4500)
    expect(grid.beatAtTime(4500)).toBeCloseTo(5.5)
    expect(grid.beatAtTime(1250)).toBeCloseTo(0.5)
    expect(grid.barStartsBetween(0, 9).map((b) => b.beat)).toEqual([0, 4, 8])
  })
})

describe('operaciones de la partitura', () => {
  const base = () => addTrack({ tracks: [] }, 'guitarra', 'tr1')

  it('agrega, reemplaza, edita, borra y transpone notas', () => {
    let s = base()
    expect(s.tracks[0]).toMatchObject({ name: 'Guitarra acústica', notation: 'treble', notes: [] })
    s = addNote(s, 'tr1', { id: 'n1', beat: 1, value: 'q', pitch: 60 })
    s = addNote(s, 'tr1', { id: 'n2', beat: 0, value: '8', pitch: 64 })
    s = addNote(s, 'tr1', { id: 'n3', beat: 1, value: 'h', pitch: 60 }) // misma altura y pulso: reemplaza
    expect(s.tracks[0].notes.map((n) => n.id)).toEqual(['n2', 'n3'])
    s = addNote(s, 'tr1', { id: 'n4', beat: 1, value: 'q', pitch: 67 }) // acorde: se suma
    expect(s.tracks[0].notes).toHaveLength(3)
    s = addNote(s, 'tr1', { id: 'r1', beat: 1, value: 'q', rest: true, pitch: 50 }) // silencio: limpia el pulso
    expect(s.tracks[0].notes.map((n) => n.id)).toEqual(['n2', 'r1'])
    expect(s.tracks[0].notes[1].pitch).toBeUndefined()
    s = updateNote(s, 'tr1', 'n2', { pitch: 65 })
    s = transposeTrack(s, 'tr1', 12)
    expect(s.tracks[0].notes[0].pitch).toBe(77)
    s = removeNote(s, 'tr1', 'n2')
    expect(s.tracks[0].notes.map((n) => n.id)).toEqual(['r1'])
  })

  it('nombra las pistas repetidas y la percusión no se transpone', () => {
    let s = addTrack(base(), 'guitarra', 'tr2')
    expect(s.tracks[1].name).toBe('Guitarra acústica 2')
    s = addTrack(s, 'bateria', 'dr')
    s = addNote(s, 'dr', { id: 'k', beat: 0, value: 'q', piece: 'bombo' })
    s = transposeTrack(s, 'dr', 5)
    expect(s.tracks[2].notes[0]).toMatchObject({ piece: 'bombo' })
  })

  it('se deshace y rehace como el resto del editor', () => {
    const h = new CommandHistory()
    let b = Beatmap.createDefault('s', 'B', null)
    b = h.run(cmd.score('Agregar pista', (s) => addTrack(s, 'piano', 'p')), b)
    b = h.run(cmd.score('Agregar nota', (s) => addNote(s, 'p', { id: 'a', beat: 0, value: 'q', pitch: 60 })), b)
    expect(b.score.tracks[0].notes).toHaveLength(1)
    b = h.undo(b)!
    expect(b.score.tracks[0].notes).toHaveLength(0)
    b = h.undo(b)!
    expect(b.score.tracks).toHaveLength(0)
  })
})

describe('validación y base de datos', () => {
  const validator = new BeatmapValidator(new Set(DEFAULT_INSTRUMENTS.map((i) => i.key)))

  it('acepta partituras correctas y rechaza notas inválidas', () => {
    let b = Beatmap.createDefault('s', 'B', null)
    b = b.updateScore((s) => addNote(addTrack(s, 'bateria', 'd'), 'd', { id: 'x', beat: 0, value: 'q', piece: 'caja' }))
    expect(validator.validate(b.toData(), 60000)).toEqual([])
    const bad = b.updateScore((s) => addNote(s, 'd', { id: 'y', beat: 1, value: 'q', piece: 'gong_inexistente' })).toData()
    expect(validator.validate(bad, 60000).map((e) => e.message).join()).toContain('nota inválida')
    const badNotation = b.updateScore((s) => ({ tracks: [{ ...s.tracks[0], notation: 'tab' }] })).toData()
    expect(validator.validate(badNotation, 60000).map((e) => e.message).join()).toContain('no admite')
  })

  it('guarda la partitura en el JSONB del beatmap y se puede consultar', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bpc-score-'))
    const db = await createDatabase(null, '')
    try {
      const s = await createServices(db, dir)
      const { samples, sampleRate } = synthClicks({ bpm: 100, startMs: 1000, durationS: 6 })
      const wav = join(dir, 'Banda - Tema.wav')
      await writeFile(wav, encodeWav(samples, sampleRate))
      const { song } = await s.songs.importFile(wav)
      await s.songs.updateAnalysis(song.id, { bpm: 100, confidence: 1, candidates: [100], firstBeatMs: 1000 }, 6000)
      const created = await s.beatmaps.create(song.id, 'Con partitura')
      const withScore = Beatmap.fromData(created)
        .updateScore((x) => addNote(addTrack(x, 'bateria', 'd'), 'd', { id: 'k', beat: 0, value: 'q', piece: 'bombo' }))
        .updateScore((x) => addNote(addTrack(x, 'bajo', 'b'), 'b', { id: 'n', beat: 1, value: 'h', pitch: 40 }))
      expect((await s.beatmaps.save(withScore.toData())).ok).toBe(true)

      const reloaded = await s.beatmaps.get(created.id)
      expect(reloaded.score?.tracks.map((t) => t.instrument)).toEqual(['bateria', 'bajo'])
      expect(reloaded.score?.tracks[1].notes[0]).toMatchObject({ beat: 1, value: 'h', pitch: 40 })

      const rows = await db.query<{ id: string }>(`SELECT id FROM beatmaps WHERE data @> '{"score":{"tracks":[{"instrument":"bateria"}]}}'`)
      expect(rows.map((r) => r.id)).toEqual([created.id])
    } finally {
      await db.close()
      await rm(dir, { recursive: true, force: true })
    }
  })
})
