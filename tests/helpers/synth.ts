/** Genera audio sintético con golpes regulares para probar la detección de BPM. */
export function synthClicks(opts: {
  bpm: number
  startMs: number
  durationS: number
  sampleRate?: number
  accentEvery?: number
  noise?: number
}): { samples: Float32Array; sampleRate: number } {
  const sampleRate = opts.sampleRate ?? 44100
  const n = Math.floor(opts.durationS * sampleRate)
  const samples = new Float32Array(n)
  let seed = 12345
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x7fffffff - 0.5
  }
  const noise = opts.noise ?? 0.01
  for (let i = 0; i < n; i++) samples[i] = rand() * noise
  const interval = (60 / opts.bpm) * sampleRate
  const clickLen = Math.floor(0.03 * sampleRate)
  let k = 0
  for (let pos = (opts.startMs / 1000) * sampleRate; pos < n; pos += interval, k++) {
    const amp = opts.accentEvery && k % opts.accentEvery === 0 ? 0.9 : 0.6
    const start = Math.round(pos)
    for (let j = 0; j < clickLen && start + j < n; j++) {
      const env = Math.exp(-j / (0.004 * sampleRate))
      samples[start + j] += amp * env * (rand() * 1.2 + Math.sin((2 * Math.PI * 1800 * j) / sampleRate) * 0.6)
    }
  }
  return { samples, sampleRate }
}

/** Codifica muestras mono como WAV PCM de 16 bits. */
export function encodeWav(samples: Float32Array, sampleRate: number): Buffer {
  const buf = Buffer.alloc(44 + samples.length * 2)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + samples.length * 2, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(samples.length * 2, 40)
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]))
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2)
  }
  return buf
}
