export type ClickKind = 'accent' | 'beat' | 'sub' | 'count'

const CLICKS: Record<ClickKind, { freq: number; gain: number; length: number }> = {
  accent: { freq: 1760, gain: 1, length: 0.05 },
  beat: { freq: 1175, gain: 0.7, length: 0.04 },
  sub: { freq: 880, gain: 0.35, length: 0.025 },
  count: { freq: 660, gain: 0.9, length: 0.08 }
}

/** Genera los clics del metrónomo con osciladores programados en el reloj de audio. */
export class Metronome {
  private scheduled = new Set<OscillatorNode>()
  volume = 0.7

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode
  ) {}

  click(at: number, kind: ClickKind): void {
    const spec = CLICKS[kind]
    const t = Math.max(at, this.ctx.currentTime)
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = kind === 'count' ? 'triangle' : 'square'
    osc.frequency.value = spec.freq
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(spec.gain * this.volume * 0.35, t + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + spec.length)
    osc.connect(gain).connect(this.out)
    osc.start(t)
    osc.stop(t + spec.length + 0.01)
    this.scheduled.add(osc)
    osc.onended = () => {
      this.scheduled.delete(osc)
      gain.disconnect()
    }
  }

  /** Cancela los clics que ya estaban programados (al pausar o saltar). */
  cancelAll(): void {
    for (const osc of this.scheduled) {
      try {
        osc.stop()
      } catch {
        /* ya detenido */
      }
    }
    this.scheduled.clear()
  }
}
