import { describe, expect, it } from 'vitest'
import { beatPulse, binFor, seeded, spectrumHue, spindle } from '@shared/visual/chromatic'

describe('gráfico de pulsaciones cromático', () => {
  it('recorre el espectro de azul a morado pasando por cian, verde, amarillo y rojo', () => {
    const hueAt = (t: number) => spectrumHue(t)
    expect(hueAt(0)).toBe(220) // azul
    expect(hueAt(0.12)).toBeGreaterThan(180) // cian
    expect(hueAt(0.12)).toBeLessThan(195)
    expect(hueAt(0.3)).toBeGreaterThan(110) // verde
    expect(hueAt(0.3)).toBeLessThan(140)
    expect(hueAt(0.55)).toBeGreaterThan(50) // amarillo
    expect(hueAt(0.55)).toBeLessThan(70)
    expect(hueAt(0.75)).toBeGreaterThanOrEqual(355) // rojo (dio la vuelta)
    expect(hueAt(1)).toBe(285) // morado
    expect(hueAt(-1)).toBe(220)
    expect(hueAt(2)).toBe(285)
  })

  it('el pulso golpea en cada tiempo, más fuerte en el 1, y decae', () => {
    expect(beatPulse(-10, true)).toBe(1)
    expect(beatPulse(0, true)).toBeCloseTo(1.75)
    expect(beatPulse(0, false)).toBeCloseTo(1.4)
    expect(beatPulse(600, true)).toBeLessThan(1.02)
  })

  it('forma de huso: más alto junto al reloj que en el borde', () => {
    expect(spindle(0)).toBeCloseTo(1)
    expect(spindle(1)).toBeCloseTo(0.18)
    expect(spindle(0.5)).toBeGreaterThan(spindle(0.9))
  })

  it('asigna graves junto al reloj y agudos hacia el borde, dentro del rango', () => {
    expect(binFor(0, 1024)).toBe(2)
    expect(binFor(1, 1024)).toBe(614)
    expect(binFor(0.5, 1024)).toBeGreaterThan(binFor(0.2, 1024))
    expect(binFor(1, 4)).toBeLessThanOrEqual(3)
  })

  it('los valores aleatorios son estables y están entre 0 y 1', () => {
    expect(seeded(5, 1)).toBe(seeded(5, 1))
    for (let i = 0; i < 100; i++) {
      const v = seeded(i, 2)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})
