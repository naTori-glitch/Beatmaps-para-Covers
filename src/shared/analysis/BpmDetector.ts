import type { AnalysisResult } from '../domain/types'

/** Contrato del detector: el prototipo usa esta versión en TypeScript; la final puede ser un proceso Python. */
export interface IBpmDetector {
  detect(samples: Float32Array, sampleRate: number): AnalysisResult
}

export interface BpmDetectorOptions {
  minBpm?: number
  maxBpm?: number
  /** Tempo preferido cuando hay ambigüedad (60 vs 120). */
  preferredBpm?: number
}

/**
 * Detección de BPM por energía + autocorrelación:
 * 1. Filtro de pre-énfasis para resaltar los golpes.
 * 2. Energía logarítmica por bloques de ~6 ms y su derivada positiva (curva de "onsets").
 * 3. Autocorrelación de esa curva en el rango de tempos, con una preferencia suave por ~120 BPM.
 * 4. Fase: el desfase que mejor alinea la rejilla con los golpes da el primer pulso.
 */
export class BpmDetector implements IBpmDetector {
  private readonly minBpm: number
  private readonly maxBpm: number
  private readonly preferredBpm: number

  constructor(opts: BpmDetectorOptions = {}) {
    this.minBpm = opts.minBpm ?? 50
    this.maxBpm = opts.maxBpm ?? 210
    this.preferredBpm = opts.preferredBpm ?? 120
  }

  detect(samples: Float32Array, sampleRate: number): AnalysisResult {
    const block = Math.max(1, Math.round(sampleRate * 0.0058))
    const fps = sampleRate / block
    const onset = this.onsetCurve(samples, block, fps)
    const fallback: AnalysisResult = { bpm: this.preferredBpm, confidence: 0, candidates: [], firstBeatMs: 0 }
    if (onset.length < fps * 4) return fallback

    const lagMin = Math.max(1, Math.floor((60 * fps) / this.maxBpm))
    const lagMax = Math.ceil((60 * fps) / this.minBpm)
    const ac = new Float64Array(lagMax + 2)
    for (let lag = lagMin - 1; lag <= lagMax + 1; lag++) {
      let sum = 0
      for (let i = 0; i + lag < onset.length; i++) sum += onset[i] * onset[i + lag]
      ac[lag] = sum / (onset.length - lag)
    }

    const score = (lag: number): number => {
      const bpm = (60 * fps) / lag
      const octaves = Math.log2(bpm / this.preferredBpm)
      return ac[lag] * Math.exp(-0.5 * octaves * octaves)
    }

    // Máximos locales ponderados.
    const peaks: { lag: number; s: number }[] = []
    for (let lag = lagMin; lag <= lagMax; lag++) {
      const s = score(lag)
      if (s > 0 && s >= score(lag - 1) && s >= score(lag + 1)) peaks.push({ lag, s })
    }
    if (peaks.length === 0) return fallback
    peaks.sort((a, b) => b.s - a.s)

    const best = peaks[0].lag
    const lagFrac = best + this.parabolicOffset(ac[best - 1], ac[best], ac[best + 1])
    const bpm = Math.round(((60 * fps) / lagFrac) * 10) / 10

    let mean = 0
    for (let lag = lagMin; lag <= lagMax; lag++) mean += ac[lag]
    mean /= lagMax - lagMin + 1
    const confidence = Math.max(0, Math.min(1, (ac[best] - mean) / (ac[best] + 1e-12)))

    // El primer candidato es el BPM elegido (con la misma precisión que `bpm`).
    const candidates: number[] = [bpm]
    for (const p of peaks.slice(1)) {
      const b = Math.round(((60 * fps) / p.lag) * 10) / 10
      if (candidates.every((c) => Math.abs(c - b) > 2)) candidates.push(b)
      if (candidates.length === 3) break
    }

    const firstBeatMs = this.firstBeat(onset, lagFrac, fps)
    return { bpm, confidence: Math.round(confidence * 100) / 100, candidates, firstBeatMs }
  }

  private onsetCurve(samples: Float32Array, block: number, fps: number): Float32Array {
    const frames = Math.floor(samples.length / block)
    const env = new Float32Array(frames)
    let prev = 0
    for (let f = 0; f < frames; f++) {
      let e = 0
      const base = f * block
      for (let i = 0; i < block; i++) {
        const x = samples[base + i]
        const y = x - 0.97 * prev
        prev = x
        e += y * y
      }
      env[f] = Math.log1p((1000 * e) / block)
    }
    const diff = new Float32Array(frames)
    for (let f = 1; f < frames; f++) diff[f] = Math.max(0, env[f] - env[f - 1])

    // Quitar la media local (~0,5 s) para que las partes fuertes no dominen.
    const win = Math.max(1, Math.round(0.25 * fps))
    const out = new Float32Array(frames)
    let acc = 0
    for (let f = 0; f < frames; f++) {
      acc += diff[f]
      if (f - 2 * win - 1 >= 0) acc -= diff[f - 2 * win - 1]
      const center = f - win
      if (center >= 0) {
        const n = Math.min(f + 1, 2 * win + 1)
        out[center] = Math.max(0, diff[center] - acc / n)
      }
    }
    return out
  }

  private parabolicOffset(a: number, b: number, c: number): number {
    const denom = a - 2 * b + c
    if (Math.abs(denom) < 1e-12) return 0
    return Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom))
  }

  private firstBeat(onset: Float32Array, period: number, fps: number): number {
    const sample = (pos: number): number => {
      const i = Math.round(pos)
      return i >= 0 && i < onset.length ? onset[i] : 0
    }
    // Fase que mejor alinea la rejilla con los golpes.
    let bestPhase = 0
    let bestSum = -1
    const steps = Math.ceil(period)
    for (let p = 0; p < steps; p++) {
      let sum = 0
      for (let pos = p; pos < onset.length; pos += period) sum += sample(pos - 1) * 0.5 + sample(pos) + sample(pos + 1) * 0.5
      if (sum > bestSum) {
        bestSum = sum
        bestPhase = p
      }
    }
    // Primer golpe claro de la canción.
    let max = 0
    for (let i = 0; i < onset.length; i++) if (onset[i] > max) max = onset[i]
    const threshold = max * 0.3
    let firstOnset = 0
    for (let i = 0; i < onset.length; i++) {
      if (onset[i] >= threshold) {
        firstOnset = i
        break
      }
    }
    let beat = bestPhase
    while (beat < firstOnset - period / 4) beat += period
    // Afinar: el golpe real más cercano a la predicción (±1/8 de pulso).
    const radius = Math.max(1, Math.floor(period / 8))
    let refined = Math.round(beat)
    for (let i = Math.round(beat) - radius; i <= Math.round(beat) + radius; i++) {
      if (i >= 0 && i < onset.length && onset[i] > onset[refined]) refined = i
    }
    return Math.round((refined * 1000) / fps)
  }
}
