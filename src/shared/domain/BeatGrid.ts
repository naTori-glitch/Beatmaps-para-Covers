import type { TimingPoint } from './types'

export interface Beat {
  timeMs: number
  /** Compás (0 = primer compás desde el inicio). */
  bar: number
  /** Tiempo dentro del compás, empezando en 1 (el "1-2-3" del metrónomo). */
  beatInBar: number
  /** 0 si cae en el pulso; 1..n-1 para subdivisiones. */
  sub: number
}

interface Segment {
  startMs: number
  endMs: number
  intervalMs: number
  beatsPerBar: number
  barOffset: number
}

const EPS = 1e-6

/**
 * Rejilla de pulsos calculada a partir de los timing points.
 * No se guarda en la base de datos: se reconstruye cada vez que cambia el tempo.
 */
export class BeatGrid {
  private readonly segments: Segment[]

  constructor(timingPoints: TimingPoint[], offsetMs = 0) {
    const points = [...timingPoints].sort((a, b) => a.timeMs - b.timeMs)
    if (points.length === 0) throw new Error('Se necesita al menos un timing point')
    this.segments = []
    let barOffset = 0
    points.forEach((tp, i) => {
      const startMs = tp.timeMs + offsetMs
      const endMs = i + 1 < points.length ? points[i + 1].timeMs + offsetMs : Number.POSITIVE_INFINITY
      const intervalMs = 60000 / tp.bpm
      this.segments.push({ startMs, endMs, intervalMs, beatsPerBar: tp.beatsPerBar, barOffset })
      if (Number.isFinite(endMs)) {
        const beats = Math.ceil((endMs - startMs) / intervalMs - EPS)
        // Un cambio de tempo siempre empieza un compás nuevo.
        barOffset += Math.ceil(beats / tp.beatsPerBar)
      }
    })
  }

  get startMs(): number {
    return this.segments[0].startMs
  }

  /** Pulsos (y subdivisiones) en el rango [fromMs, toMs). */
  beatsBetween(fromMs: number, toMs: number, subdivision = 1): Beat[] {
    const out: Beat[] = []
    for (const seg of this.segments) {
      const lo = Math.max(fromMs, seg.startMs)
      const hi = Math.min(toMs, seg.endMs)
      if (lo >= hi) continue
      const step = seg.intervalMs / subdivision
      let k = Math.max(0, Math.ceil((lo - seg.startMs) / step - EPS))
      for (;;) {
        const t = seg.startMs + k * step
        if (t >= hi - EPS) break
        const beatIdx = Math.floor(k / subdivision)
        out.push({
          timeMs: t,
          bar: seg.barOffset + Math.floor(beatIdx / seg.beatsPerBar),
          beatInBar: (beatIdx % seg.beatsPerBar) + 1,
          sub: k % subdivision
        })
        k++
      }
    }
    return out
  }

  private segmentAt(ms: number): Segment {
    for (let i = this.segments.length - 1; i >= 0; i--) {
      if (ms >= this.segments[i].startMs - EPS) return this.segments[i]
    }
    return this.segments[0]
  }

  intervalAt(ms: number): number {
    return this.segmentAt(ms).intervalMs
  }

  beatsPerBarAt(ms: number): number {
    return this.segmentAt(ms).beatsPerBar
  }

  /** Último pulso en o antes de `ms` (el primero si `ms` es anterior al inicio). */
  beatAt(ms: number): Beat {
    const seg = this.segmentAt(ms)
    const k = Math.max(0, Math.floor((ms - seg.startMs) / seg.intervalMs + EPS))
    return {
      timeMs: seg.startMs + k * seg.intervalMs,
      bar: seg.barOffset + Math.floor(k / seg.beatsPerBar),
      beatInBar: (k % seg.beatsPerBar) + 1,
      sub: 0
    }
  }

  /**
   * Tiempo al avanzar (n > 0) o retroceder (n < 0) n pulsos desde `ms` (flechas del editor).
   * Usa una tolerancia de 1 ms: un cabezal que está sobre un pulso puede quedar unas
   * milmillonésimas por debajo por redondeo, y sin tolerancia no avanzaría.
   */
  step(ms: number, n: number): number {
    const TOL = 1
    const beat = this.beatAt(ms + TOL)
    const interval = this.intervalAt(ms + TOL)
    if (beat.timeMs > ms + TOL) return n > 0 ? beat.timeMs : ms + interval * n // antes del inicio
    if (n > 0) return beat.timeMs + interval * n
    // Hacia atrás: primero al inicio del pulso actual si el cabezal está a mitad de pulso.
    return ms - beat.timeMs > TOL ? beat.timeMs : beat.timeMs + interval * n
  }

  /** Ajusta un tiempo al pulso o subdivisión más cercana. */
  snap(ms: number, subdivision = 1): number {
    const seg = this.segmentAt(ms)
    const step = seg.intervalMs / subdivision
    const k = Math.max(0, Math.round((ms - seg.startMs) / step))
    const t = seg.startMs + k * step
    return Math.round(Math.min(t, seg.endMs))
  }
}
