import type { PercussionSound, SynthKind } from '@shared/score/instruments'

const midiHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12)

/**
 * Sintetizador de la partitura: cada instrumento suena con un timbre aproximado
 * (cuerda pulsada, bajo, piano, metales, flauta, voz...) y la percusión con sonidos sintetizados.
 * Todo se programa en el reloj de audio, igual que el metrónomo.
 */
export class NoteSynth {
  private scheduled = new Set<AudioScheduledSourceNode>()
  private noise: AudioBuffer | null = null
  private bus: DynamicsCompressorNode

  constructor(
    private readonly ctx: AudioContext,
    out: AudioNode
  ) {
    // Compresor suave: varias pistas a la vez no saturan la salida.
    this.bus = ctx.createDynamicsCompressor()
    this.bus.threshold.value = -12
    this.bus.ratio.value = 6
    this.bus.attack.value = 0.003
    this.bus.release.value = 0.15
    this.bus.connect(out)
  }

  /** Nota con altura. `dur` en segundos. */
  note(at: number, kind: SynthKind, midi: number, dur: number, velocity = 0.8, volume = 0.8): void {
    const t = Math.max(at, this.ctx.currentTime)
    const f = midiHz(midi)
    const level = 0.22 * velocity * volume
    const d = Math.max(0.06, dur)
    switch (kind) {
      case 'bass':
        this.voice(t, d, level * 1.3, 0.005, 0.08, [{ type: 'sine', f }, { type: 'triangle', f, gain: 0.5 }], { lp: 900 })
        break
      case 'piano':
        this.pluckVoice(t, Math.min(d + 0.6, 3), level, [{ type: 'triangle', f }, { type: 'sine', f: f * 2, gain: 0.3 }], 5000, 1.4)
        break
      case 'organ':
        this.voice(t, d, level * 0.7, 0.01, 0.06, [{ type: 'sine', f }, { type: 'sine', f: f * 2, gain: 0.5 }, { type: 'sine', f: f * 3, gain: 0.25 }])
        break
      case 'synth':
        this.voice(t, d, level * 0.6, 0.01, 0.12, [{ type: 'sawtooth', f }, { type: 'sawtooth', f: f * 1.005, gain: 0.6 }], { lp: 2200 })
        break
      case 'bowed':
        this.voice(t, d, level * 0.6, 0.09, 0.18, [{ type: 'sawtooth', f }], { lp: 1900, vibrato: 5.5 })
        break
      case 'flute':
        this.voice(t, d, level * 0.9, 0.05, 0.1, [{ type: 'sine', f }, { type: 'triangle', f: f * 2, gain: 0.08 }], { vibrato: 5, breath: 0.05 })
        break
      case 'reed':
        this.voice(t, d, level * 0.55, 0.03, 0.08, [{ type: 'square', f }], { lp: 1500, vibrato: 4.5 })
        break
      case 'accordion':
        this.voice(t, d, level * 0.45, 0.03, 0.08, [{ type: 'square', f }, { type: 'sawtooth', f: f * 1.004, gain: 0.7 }], { lp: 1800 })
        break
      case 'brass':
        this.voice(t, d, level * 0.55, 0.04, 0.1, [{ type: 'sawtooth', f }], { lp: 700, lpTo: 2600 })
        break
      case 'voice':
        this.voice(t, d, level * 0.8, 0.08, 0.15, [{ type: 'sawtooth', f }], { formants: [800, 1150], vibrato: 5.2 })
        break
      case 'mallet':
        this.pluckVoice(t, 0.7, level * 1.1, [{ type: 'sine', f }, { type: 'sine', f: f * 4, gain: 0.25 }], 6000, 0.5)
        break
      case 'bell':
        this.pluckVoice(t, 2, level * 0.8, [{ type: 'sine', f }, { type: 'sine', f: f * 2.76, gain: 0.35 }], 8000, 1.6)
        break
      case 'timpani':
        this.drum(t, 'tom', f, velocity, volume * 1.4, 1.2)
        break
      case 'electric':
        this.pluckVoice(t, Math.min(d + 0.3, 2.5), level * 0.7, [{ type: 'sawtooth', f }, { type: 'square', f: f * 0.5, gain: 0.3 }], 2600, 1.2)
        break
      case 'nylon':
        this.pluckVoice(t, Math.min(d + 0.4, 2), level, [{ type: 'triangle', f }], 2200, 0.9)
        break
      default:
        // pluck (guitarra de acero, charango...)
        this.pluckVoice(t, Math.min(d + 0.4, 2), level, [{ type: 'triangle', f }, { type: 'sawtooth', f, gain: 0.25 }], 3500, 0.8)
    }
  }

  /** Golpe de percusión. `tune` en Hz para tambores afinables. */
  drum(at: number, sound: PercussionSound, tune = 200, velocity = 0.8, volume = 0.8, length?: number): void {
    const t = Math.max(at, this.ctx.currentTime)
    const lv = 0.5 * velocity * volume
    switch (sound) {
      case 'kick':
        this.pitchDrop(t, 150, 45, 0.12, lv * 1.6, 0.4)
        break
      case 'snare':
        this.noiseHit(t, 'bandpass', 1800, lv * 1.1, 0.18)
        this.pitchDrop(t, 200, 160, 0.05, lv * 0.7, 0.1)
        break
      case 'rim':
        this.tone(t, 'square', 1700, lv * 0.5, 0.03)
        this.noiseHit(t, 'highpass', 3000, lv * 0.5, 0.03)
        break
      case 'hat':
        this.noiseHit(t, 'highpass', 7000, lv * 0.6, 0.05)
        break
      case 'hatOpen':
        this.noiseHit(t, 'highpass', 6500, lv * 0.55, 0.35)
        break
      case 'crash':
        this.noiseHit(t, 'highpass', 4000, lv * 0.7, 1.4)
        break
      case 'ride':
        this.noiseHit(t, 'bandpass', 6000, lv * 0.45, 0.9)
        this.tone(t, 'sine', 3200, lv * 0.15, 0.6)
        break
      case 'tom':
        this.pitchDrop(t, tune, tune * 0.62, 0.25, lv * 1.2, length ?? 0.38)
        break
      case 'conga':
        this.pitchDrop(t, tune * 1.08, tune, 0.03, lv * 1.1, 0.28)
        this.noiseHit(t, 'bandpass', tune * 4, lv * 0.2, 0.03)
        break
      case 'wood':
        this.tone(t, 'sine', 1150, lv * 0.9, 0.05)
        break
      case 'cowbell':
        this.tone(t, 'square', 587, lv * 0.35, 0.25)
        this.tone(t, 'square', 845, lv * 0.3, 0.25)
        break
      case 'shaker':
        this.noiseHit(t, 'highpass', 5000, lv * 0.5, 0.09, 0.02)
        break
      case 'tambourine':
        this.noiseHit(t, 'highpass', 6000, lv * 0.6, 0.22)
        this.tone(t, 'triangle', 2600, lv * 0.1, 0.15)
        break
      case 'guiro':
        for (let i = 0; i < 5; i++) this.noiseHit(t + i * 0.035, 'bandpass', 3200, lv * 0.45, 0.03)
        break
      case 'clap':
        for (let i = 0; i < 3; i++) this.noiseHit(t + i * 0.012, 'bandpass', 1200, lv * 0.7, 0.06)
        break
      case 'triangle':
        this.tone(t, 'sine', 4200, lv * 0.3, 1.2)
        break
    }
  }

  cancelAll(): void {
    for (const s of this.scheduled) {
      try {
        s.stop()
      } catch {
        /* ya detenido */
      }
    }
    this.scheduled.clear()
  }

  // ---------- piezas internas ----------

  private track(src: AudioScheduledSourceNode, nodes: AudioNode[]): void {
    this.scheduled.add(src)
    src.onended = () => {
      this.scheduled.delete(src)
      src.disconnect()
      for (const n of nodes) n.disconnect()
    }
  }

  private envelopeGain(t: number, peak: number, attack: number, hold: number, release: number): GainNode {
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack)
    g.gain.setValueAtTime(Math.max(0.0002, peak), t + Math.max(attack, hold))
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack, hold) + release)
    return g
  }

  /** Voz sostenida (vientos, cuerdas frotadas, órgano...): suena mientras dura la nota. */
  private voice(
    t: number,
    dur: number,
    peak: number,
    attack: number,
    release: number,
    oscs: { type: OscillatorType; f: number; gain?: number }[],
    opts: { lp?: number; lpTo?: number; vibrato?: number; breath?: number; formants?: number[] } = {}
  ): void {
    const env = this.envelopeGain(t, peak, attack, dur, release)
    const nodes: AudioNode[] = [env]
    let input: AudioNode = env
    if (opts.formants) {
      const merge = this.ctx.createGain()
      for (const fq of opts.formants) {
        const bp = this.ctx.createBiquadFilter()
        bp.type = 'bandpass'
        bp.frequency.value = fq
        bp.Q.value = 6
        bp.connect(merge)
        env.connect(bp)
        nodes.push(bp)
      }
      merge.gain.value = 3
      merge.connect(this.bus)
      nodes.push(merge)
    } else if (opts.lp) {
      const lp = this.ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(opts.lp, t)
      if (opts.lpTo) lp.frequency.linearRampToValueAtTime(opts.lpTo, t + Math.min(0.12, dur))
      env.connect(lp)
      lp.connect(this.bus)
      nodes.push(lp)
    } else {
      env.connect(this.bus)
    }
    input = env
    const end = t + dur + release + 0.05
    for (const o of oscs) {
      const osc = this.ctx.createOscillator()
      osc.type = o.type
      osc.frequency.value = o.f
      const g = this.ctx.createGain()
      g.gain.value = o.gain ?? 1
      osc.connect(g).connect(input)
      if (opts.vibrato) {
        const lfo = this.ctx.createOscillator()
        const depth = this.ctx.createGain()
        lfo.frequency.value = opts.vibrato
        depth.gain.setValueAtTime(0, t)
        depth.gain.linearRampToValueAtTime(o.f * 0.006, t + Math.min(0.4, dur))
        lfo.connect(depth).connect(osc.frequency)
        lfo.start(t)
        lfo.stop(end)
        this.track(lfo, [depth])
      }
      osc.start(t)
      osc.stop(end)
      this.track(osc, [g, ...nodes])
    }
    if (opts.breath) this.noiseHit(t, 'bandpass', 2500, peak * opts.breath * 10, Math.min(dur, 0.3), attack)
  }

  /** Cuerda pulsada o golpeada: ataque rápido y caída natural. */
  private pluckVoice(t: number, length: number, peak: number, oscs: { type: OscillatorType; f: number; gain?: number }[], brightness: number, decay: number): void {
    const env = this.ctx.createGain()
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(peak, t + 0.004)
    env.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.2, Math.min(length, decay * 2.5)))
    const lp = this.ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(brightness, t)
    lp.frequency.exponentialRampToValueAtTime(Math.max(300, brightness * 0.18), t + decay)
    env.connect(lp).connect(this.bus)
    const end = t + Math.max(0.25, Math.min(length, decay * 2.5)) + 0.05
    for (const o of oscs) {
      const osc = this.ctx.createOscillator()
      osc.type = o.type
      osc.frequency.value = o.f
      const g = this.ctx.createGain()
      g.gain.value = o.gain ?? 1
      osc.connect(g).connect(env)
      osc.start(t)
      osc.stop(end)
      this.track(osc, [g, env, lp])
    }
  }

  private tone(t: number, type: OscillatorType, f: number, peak: number, length: number): void {
    const osc = this.ctx.createOscillator()
    osc.type = type
    osc.frequency.value = f
    const env = this.envelopeGain(t, peak, 0.002, 0, length)
    osc.connect(env).connect(this.bus)
    osc.start(t)
    osc.stop(t + length + 0.05)
    this.track(osc, [env])
  }

  private pitchDrop(t: number, from: number, to: number, sweep: number, peak: number, length: number): void {
    const osc = this.ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(from, t)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + sweep)
    const env = this.envelopeGain(t, peak, 0.002, 0, length)
    osc.connect(env).connect(this.bus)
    osc.start(t)
    osc.stop(t + length + 0.05)
    this.track(osc, [env])
  }

  private noiseHit(t: number, type: BiquadFilterType, f: number, peak: number, length: number, attack = 0.002): void {
    const src = this.ctx.createBufferSource()
    src.buffer = this.noiseBuffer()
    const filter = this.ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = f
    const env = this.envelopeGain(t, peak, attack, 0, length)
    src.connect(filter).connect(env).connect(this.bus)
    src.start(t)
    src.stop(t + length + attack + 0.05)
    this.track(src, [filter, env])
  }

  private noiseBuffer(): AudioBuffer {
    if (!this.noise) {
      const len = Math.floor(this.ctx.sampleRate * 1.5)
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    }
    return this.noise
  }
}
