import { describe, expect, it } from 'vitest'
import { BpmDetector } from '@shared/analysis/BpmDetector'
import { computePeaks } from '@shared/analysis/waveform'
import { synthClicks } from '../helpers/synth'

describe('BpmDetector', () => {
  const detector = new BpmDetector()

  for (const bpm of [72, 90, 120, 145]) {
    it(`detecta ${bpm} BPM y el primer pulso`, () => {
      const { samples, sampleRate } = synthClicks({ bpm, startMs: 2300, durationS: 30, accentEvery: 4 })
      const r = detector.detect(samples, sampleRate)
      expect(Math.abs(r.bpm - bpm)).toBeLessThan(1)
      expect(Math.abs(r.firstBeatMs - 2300)).toBeLessThan(25)
      expect(r.confidence).toBeGreaterThan(0.3)
    })
  }

  it('devuelve confianza 0 en silencio', () => {
    const r = detector.detect(new Float32Array(44100 * 10), 44100)
    expect(r.confidence).toBe(0)
  })
})

describe('computePeaks', () => {
  it('genera 100 cubetas por segundo', () => {
    const samples = new Float32Array(44100 * 2).map((_, i) => Math.sin(i / 10))
    const p = computePeaks(samples, 44100)
    expect(p.max.length).toBe(200)
    expect(p.max[50]).toBeGreaterThan(0.9)
    expect(p.min[50]).toBeLessThan(-0.9)
  })
})
