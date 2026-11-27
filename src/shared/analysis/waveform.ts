export interface WaveformPeaks {
  /** Pares min/max por cubeta. */
  min: Float32Array
  max: Float32Array
  bucketsPerSecond: number
}

export function mixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0]
  const out = new Float32Array(channels[0].length)
  for (const ch of channels) for (let i = 0; i < out.length; i++) out[i] += ch[i] / channels.length
  return out
}

/** Reduce el audio a picos (100 por segundo) para dibujar la forma de onda rápido. */
export function computePeaks(samples: Float32Array, sampleRate: number, bucketsPerSecond = 100): WaveformPeaks {
  const size = Math.max(1, Math.floor(sampleRate / bucketsPerSecond))
  const n = Math.ceil(samples.length / size)
  const min = new Float32Array(n)
  const max = new Float32Array(n)
  for (let b = 0; b < n; b++) {
    let lo = 0
    let hi = 0
    const end = Math.min(samples.length, (b + 1) * size)
    for (let i = b * size; i < end; i++) {
      const v = samples[i]
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
    min[b] = lo
    max[b] = hi
  }
  return { min, max, bucketsPerSecond: sampleRate / size }
}
