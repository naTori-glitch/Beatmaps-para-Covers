import type { ClickSound } from '@shared/domain/types'

export type ClickKind = 'accent' | 'beat' | 'sub' | 'count'

/** Nivel y tono relativos de cada tipo de clic (acento más agudo y fuerte, subdivisión más suave). */
const KIND: Record<ClickKind, { gain: number; pitch: number }> = {
  accent: { gain: 1, pitch: 1.5 },
  beat: { gain: 0.7, pitch: 1 },
  sub: { gain: 0.35, pitch: 0.75 },
  count: { gain: 0.9, pitch: 0.56 }
}

/** Ganancia base: con volumen 1 (100 %) el acento electrónico suena como antes. */
const BASE_GAIN = 0.35

/** Genera los clics del metrónomo con osciladores programados en el reloj de audio. */
export class Metronome {
  private scheduled = new Set<AudioScheduledSourceNode>()
  private readonly input: DynamicsCompressorNode
  private noise: AudioBuffer | null = null
  /** Nodos creados por el clic en curso; se desconectan cuando terminan todas sus fuentes. */
  private nodes: AudioNode[] = []
  private sources: AudioScheduledSourceNode[] = []
  /** 0 a 3 (0 % a 300 %). */
  volume = 0.7
  sound: ClickSound = 'electronico'

  constructor(
    private readonly ctx: AudioContext,
    out: AudioNode
  ) {
    // Limitador: permite subir hasta 300 % sin que el clic se distorsione ni sature la salida.
    this.input = ctx.createDynamicsCompressor()
    this.input.threshold.value = -3
    this.input.knee.value = 0
    this.input.ratio.value = 20
    this.input.attack.value = 0.001
    this.input.release.value = 0.05
    this.input.connect(out)
  }

  click(at: number, kind: ClickKind, sound: ClickSound = this.sound): void {
    const t = Math.max(at, this.ctx.currentTime)
    const level = KIND[kind].gain * this.volume * BASE_GAIN
    if (level <= 0) return
    const p = KIND[kind].pitch
    this.nodes = []
    this.sources = []
    switch (sound) {
      case 'suave':
        this.tone(t, 'sine', 1175 * p, level * 1.3, 0.07)
        break
      case 'madera':
        this.tone(t, 'sine', 1300 * p, level * 1.5, 0.045, 1.6)
        this.noiseBurst(t, 'bandpass', 2400 * p, level * 0.5, 0.012)
        break
      case 'cencerro': {
        const bus = this.envelope(t, level * 1.1, 0.18)
        const band = this.ctx.createBiquadFilter()
        band.type = 'bandpass'
        band.frequency.value = 800 * p
        band.Q.value = 1.2
        this.nodes.push(band)
        band.connect(bus)
        for (const f of [587, 845]) this.source(this.osc('square', f * p), band, t, 0.2)
        break
      }
      case 'baqueta':
        this.noiseBurst(t, 'highpass', 1800 * p, level * 1.6, 0.03)
        this.tone(t, 'triangle', 420 * p, level * 0.8, 0.025)
        break
      case 'campana': {
        const length = kind === 'accent' ? 0.5 : 0.3
        this.tone(t, 'sine', 1320 * p, level * 1.2, length)
        this.tone(t, 'sine', 1320 * p * 2.76, level * 0.35, length * 0.5)
        break
      }
      default: {
        // Electrónico: el sonido original.
        const freq = { accent: 1760, beat: 1175, sub: 880, count: 660 }[kind]
        const length = { accent: 0.05, beat: 0.04, sub: 0.025, count: 0.08 }[kind]
        this.tone(t, kind === 'count' ? 'triangle' : 'square', freq, level, length)
      }
    }
    this.track(this.sources, this.nodes)
  }

  /** Muestra cómo suena: un compás de 4 tiempos con acento. */
  async preview(sound: ClickSound, volume: number): Promise<void> {
    if (this.ctx.state === 'suspended') await this.ctx.resume()
    this.volume = volume
    const t0 = this.ctx.currentTime + 0.05
    for (let i = 0; i < 4; i++) this.click(t0 + i * 0.4, i === 0 ? 'accent' : 'beat', sound)
  }

  /** Cancela los clics que ya estaban programados (al pausar o saltar). */
  cancelAll(): void {
    for (const src of this.scheduled) {
      try {
        src.stop()
      } catch {
        /* ya detenido */
      }
    }
    this.scheduled.clear()
  }

  /** Nodo de ganancia con ataque rápido y caída exponencial, conectado al limitador. */
  private envelope(t: number, peak: number, length: number): GainNode {
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(peak, t + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    gain.connect(this.input)
    this.nodes.push(gain)
    return gain
  }

  private osc(type: OscillatorType, freq: number): OscillatorNode {
    const osc = this.ctx.createOscillator()
    osc.type = type
    osc.frequency.value = freq
    return osc
  }

  /** Tono simple; `drop` > 1 hace que empiece más agudo y baje (golpe de madera). */
  private tone(t: number, type: OscillatorType, freq: number, peak: number, length: number, drop = 1): void {
    const osc = this.osc(type, freq * drop)
    if (drop !== 1) osc.frequency.exponentialRampToValueAtTime(freq, t + 0.012)
    this.source(osc, this.envelope(t, peak, length), t, length)
  }

  private noiseBurst(t: number, type: BiquadFilterType, freq: number, peak: number, length: number): void {
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuffer()
    const filter = this.ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = freq
    this.nodes.push(filter)
    filter.connect(this.envelope(t, peak, length))
    this.source(src, filter, t, length)
  }

  private source(src: AudioScheduledSourceNode, dest: AudioNode, t: number, length: number): void {
    src.connect(dest)
    src.start(t)
    src.stop(t + length + 0.01)
    this.sources.push(src)
  }

  private track(sources: AudioScheduledSourceNode[], nodes: AudioNode[]): void {
    let pending = sources.length
    for (const src of sources) {
      this.scheduled.add(src)
      src.onended = () => {
        this.scheduled.delete(src)
        src.disconnect()
        if (--pending === 0) for (const n of nodes) n.disconnect()
      }
    }
  }

  private noiseBuffer(): AudioBuffer {
    if (!this.noise) {
      const len = Math.floor(this.ctx.sampleRate * 0.25)
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    }
    return this.noise
  }
}
