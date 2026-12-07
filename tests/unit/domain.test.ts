import { describe, expect, it } from 'vitest'
import { BeatGrid } from '@shared/domain/BeatGrid'
import { Beatmap } from '@shared/domain/Beatmap'
import { BeatmapValidator } from '@shared/domain/BeatmapValidator'
import { DEFAULT_INSTRUMENTS } from '@shared/domain/instruments'

describe('BeatGrid', () => {
  it('cuenta 1-2-3 en compás de 3/4', () => {
    const grid = new BeatGrid([{ timeMs: 1000, bpm: 120, beatsPerBar: 3 }])
    const beats = grid.beatsBetween(0, 4000)
    expect(beats.map((b) => b.timeMs)).toEqual([1000, 1500, 2000, 2500, 3000, 3500])
    expect(beats.map((b) => b.beatInBar)).toEqual([1, 2, 3, 1, 2, 3])
    expect(beats.map((b) => b.bar)).toEqual([0, 0, 0, 1, 1, 1])
  })

  it('aplica el offset y las subdivisiones', () => {
    const grid = new BeatGrid([{ timeMs: 0, bpm: 60, beatsPerBar: 4 }], 20)
    const ticks = grid.beatsBetween(0, 2100, 2)
    expect(ticks.map((t) => t.timeMs)).toEqual([20, 520, 1020, 1520, 2020])
    expect(ticks.map((t) => t.sub)).toEqual([0, 1, 0, 1, 0])
  })

  it('respeta los cambios de tempo y empieza compás nuevo', () => {
    const grid = new BeatGrid([
      { timeMs: 0, bpm: 120, beatsPerBar: 4 },
      { timeMs: 3000, bpm: 60, beatsPerBar: 3 }
    ])
    const beats = grid.beatsBetween(2000, 5500)
    expect(beats.map((b) => b.timeMs)).toEqual([2000, 2500, 3000, 4000, 5000])
    // 6 pulsos de 4/4 antes del cambio = 2 compases → el cambio empieza en el compás 2.
    expect(beats[2]).toMatchObject({ bar: 2, beatInBar: 1 })
    expect(grid.intervalAt(3500)).toBe(1000)
  })

  it('avanza y retrocede pulso a pulso sin quedarse trabado por redondeo', () => {
    // 100.2 BPM: intervalo con muchos decimales (598.80...), como una canción real.
    const grid = new BeatGrid([{ timeMs: 1997, bpm: 100.2, beatsPerBar: 4 }])
    const interval = 60000 / 100.2
    let t = 0
    t = grid.step(t, 1)
    expect(t).toBe(1997) // antes del inicio: primero salta al inicio
    for (let i = 1; i <= 60; i++) {
      t = grid.step(t, 1)
      expect(t).toBeCloseTo(1997 + i * interval, 6)
    }
    for (let i = 59; i >= 0; i--) {
      t = grid.step(t, -1)
      expect(t).toBeCloseTo(1997 + i * interval, 6)
    }
    // A mitad de pulso: retroceder lleva al inicio de ese pulso.
    expect(grid.step(1997 + 2.5 * interval, -1)).toBeCloseTo(1997 + 2 * interval, 6)
  })

  it('ajusta al pulso más cercano', () => {
    const grid = new BeatGrid([{ timeMs: 100, bpm: 120, beatsPerBar: 4 }])
    expect(grid.snap(840)).toBe(600)
    expect(grid.snap(860)).toBe(1100)
    expect(grid.snap(0)).toBe(100)
    expect(grid.beatAt(1200)).toMatchObject({ timeMs: 1100, beatInBar: 3 })
  })
})

describe('Beatmap', () => {
  const base = () => Beatmap.createDefault('song_1', 'Prueba', { bpm: 98.4, confidence: 0.9, candidates: [98.4], firstBeatMs: 3120 })

  it('se crea con el análisis y 5 s de cuenta regresiva', () => {
    const b = base()
    expect(b.timing).toMatchObject({ leadInMs: 5000, songStartMs: 3120, bpmSource: 'auto' })
    expect(b.timingPoints[0]).toEqual({ timeMs: 3120, bpm: 98.4, beatsPerBar: 4 })
    expect(b.countMode).toBe('1-2-3-4')
  })

  it('es inmutable', () => {
    const a = base()
    const b = a.setBpm(120).setBeatsPerBar(3)
    expect(a.bpm).toBe(98.4)
    expect(b.bpm).toBe(120)
    expect(b.countMode).toBe('1-2-3')
    expect(b.timing.bpmSource).toBe('manual')
  })

  it('mueve el primer timing point con el inicio', () => {
    const b = base().addTempoChange(60000, 140).setSongStart(4000)
    expect(b.timingPoints.map((t) => t.timeMs)).toEqual([4000, 60000])
    expect(b.setSongStart(70000).timingPoints).toHaveLength(1)
  })

  it('agrega, ordena y edita marcadores; quita el instrumento si deja de ser solo', () => {
    let b = base()
      .addMarker({ type: 'coro', startMs: 40000, endMs: 50000, label: 'Coro', announce: true })
      .addMarker({ type: 'solo', startMs: 10000, endMs: 20000, label: 'Solo', instrument: 'quena', announce: true })
    expect(b.markers.map((m) => m.label)).toEqual(['Solo', 'Coro'])
    const soloId = b.markers[0].id
    b = b.updateMarker(soloId, { type: 'puente' })
    expect(b.marker(soloId)?.instrument).toBeUndefined()
    expect(b.removeMarker(soloId).markers).toHaveLength(1)
  })

  it('limita el BPM al rango permitido', () => {
    expect(base().setBpm(450).bpm).toBe(450)
    expect(base().setBpm(1000).bpm).toBe(500)
    expect(base().setBpm(1).bpm).toBe(20)
  })

  it('permite cambios de tempo de hasta 500 BPM', () => {
    const b = base().addTempoChange(base().timing.songStartMs + 10000, 480)
    expect(b.timingPoints.at(-1)?.bpm).toBe(480)
    expect(base().addTempoChange(base().timing.songStartMs + 10000, 900).timingPoints.at(-1)?.bpm).toBe(500)
  })
})

describe('BeatmapValidator', () => {
  const validator = new BeatmapValidator(new Set(DEFAULT_INSTRUMENTS.map((i) => i.key)))
  const b = Beatmap.createDefault('s', 'V', null)

  it('acepta un beatmap correcto', () => {
    const ok = b
      .addMarker({ type: 'coro', startMs: 1000, endMs: 5000, label: 'Coro', announce: true })
      .addMarker({ type: 'solo', startMs: 2000, endMs: 3000, label: 'Solo de charango', instrument: 'charango', announce: true })
    expect(validator.validate(ok.toData(), 10000)).toEqual([])
  })

  it('detecta superposición en el mismo carril, solos sin instrumento y marcadores fuera de la canción', () => {
    const bad = b
      .addMarker({ type: 'coro', startMs: 1000, endMs: 5000, label: 'Coro 1', announce: true })
      .addMarker({ type: 'estrofa', startMs: 4000, endMs: 6000, label: 'Estrofa', announce: true })
      .addMarker({ type: 'solo', startMs: 8000, endMs: 12000, label: 'Solo', announce: true })
    const messages = validator.validate(bad.toData(), 10000).map((e) => e.message)
    expect(messages.some((m) => m.includes('se superponen'))).toBe(true)
    expect(messages.some((m) => m.includes('necesita un instrumento'))).toBe(true)
    expect(messages.some((m) => m.includes('termina después'))).toBe(true)
  })
})
