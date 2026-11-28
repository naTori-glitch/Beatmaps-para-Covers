import { describe, expect, it } from 'vitest'
import { BeatGrid } from '@shared/domain/BeatGrid'
import { Beatmap } from '@shared/domain/Beatmap'
import { BeatmapValidator } from '@shared/domain/BeatmapValidator'
import { countInBeats } from '@shared/domain/countIn'
import { DEFAULT_INSTRUMENTS } from '@shared/domain/instruments'

describe('Conteo del bot antes de una sección', () => {
  it('dice uno-dos-tres-cuatro en los 4 pulsos previos (4/4)', () => {
    const grid = new BeatGrid([{ timeMs: 0, bpm: 120, beatsPerBar: 4 }])
    const count = countInBeats(grid, 8000)
    expect(count.map((c) => c.timeMs)).toEqual([6000, 6500, 7000, 7500])
    expect(count.map((c) => c.word)).toEqual(['uno', 'dos', 'tres', 'cuatro'])
  })

  it('cuenta solo hasta tres en compás de 3/4', () => {
    const grid = new BeatGrid([{ timeMs: 0, bpm: 60, beatsPerBar: 3 }])
    expect(countInBeats(grid, 6000).map((c) => [c.number, c.timeMs])).toEqual([[1, 3000], [2, 4000], [3, 5000]])
  })

  it('usa el tempo anterior a la sección si hay un cambio de tempo justo ahí', () => {
    const grid = new BeatGrid([
      { timeMs: 0, bpm: 120, beatsPerBar: 4 },
      { timeMs: 8000, bpm: 60, beatsPerBar: 4 }
    ])
    expect(countInBeats(grid, 8000).map((c) => c.timeMs)).toEqual([6000, 6500, 7000, 7500])
  })
})

describe('Metrónomo', () => {
  const validator = new BeatmapValidator(new Set(DEFAULT_INSTRUMENTS.map((i) => i.key)))

  it('permite subir el volumen hasta 300 % y no más', () => {
    const b = Beatmap.createDefault('song', 'Prueba')
    expect(b.setMetronome({ volume: 2.5 }).metronome.volume).toBe(2.5)
    expect(b.setMetronome({ volume: 9 }).metronome.volume).toBe(3)
    expect(b.setMetronome({ volume: -1 }).metronome.volume).toBe(0)
  })

  it('guarda el tipo de sonido y valida los desconocidos', () => {
    const b = Beatmap.createDefault('song', 'Prueba').setMetronome({ sound: 'cencerro', volume: 3 })
    expect(b.metronome.sound).toBe('cencerro')
    expect(validator.validate(b.toData(), 60000)).toEqual([])
    const bad = { ...b.toData(), metronome: { ...b.metronome, sound: 'trompeta' as never, volume: 4 } }
    expect(validator.validate(bad, 60000).map((e) => e.path).sort()).toEqual(['metronome.sound', 'metronome.volume'])
  })

  it('acepta beatmaps antiguos sin tipo de sonido', () => {
    const data = Beatmap.createDefault('song', 'Antiguo').toData()
    delete data.metronome.sound
    expect(validator.validate(data, 60000)).toEqual([])
  })
})
