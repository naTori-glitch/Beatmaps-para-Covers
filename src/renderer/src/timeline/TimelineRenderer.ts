import type { WaveformPeaks } from '@shared/analysis/waveform'
import type { Beatmap } from '@shared/domain/Beatmap'
import { countInLabel } from '@shared/domain/countIn'
import { laneOf, type Instrument, type Lane } from '@shared/domain/types'
import { formatMs, markerColor } from '../lib/format'

export const ROWS = {
  ruler: { y: 0, h: 26 },
  wave: { y: 26, h: 120 },
  secciones: { y: 146, h: 48 },
  solos: { y: 194, h: 48 },
  metro: { y: 242, h: 30 }
} as const
export const TIMELINE_HEIGHT = 272

export interface DrawState {
  beatmap: Beatmap
  peaks: WaveformPeaks | null
  durationMs: number
  zoom: number
  scrollMs: number
  playheadMs: number
  selectedId: string | null
  instruments: Instrument[]
}

export type Hit =
  | { kind: 'marker'; id: string; edge: 'start' | 'end' | null }
  | { kind: 'lane'; lane: Lane; ms: number }
  | { kind: 'time'; ms: number }

const C = {
  bg: '#1b1828',
  rulerBg: '#13111d',
  laneBg: '#211d31',
  laneAlt: '#1e1a2c',
  text: '#c9c3e6',
  dim: '#6f6890',
  bar: 'rgba(255,255,255,0.28)',
  beat: 'rgba(255,255,255,0.10)',
  sub: 'rgba(255,255,255,0.05)',
  wave: '#7f74c9',
  wavePlayed: '#b9afff',
  accent: '#ff66aa',
  tempo: '#ffd166',
  playhead: '#ffffff'
}

/** Dibuja la línea de tiempo en un canvas. No guarda estado: recibe todo en `draw`. */
export class TimelineRenderer {
  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  static msToX(ms: number, s: { zoom: number; scrollMs: number }): number {
    return ((ms - s.scrollMs) / 1000) * s.zoom
  }

  static xToMs(x: number, s: { zoom: number; scrollMs: number }): number {
    return s.scrollMs + (x / s.zoom) * 1000
  }

  draw(s: DrawState, width: number): void {
    const g = this.ctx
    const x = (ms: number) => TimelineRenderer.msToX(ms, s)
    const viewEnd = TimelineRenderer.xToMs(width, s)

    g.clearRect(0, 0, width, TIMELINE_HEIGHT)
    g.fillStyle = C.bg
    g.fillRect(0, 0, width, TIMELINE_HEIGHT)
    g.fillStyle = C.rulerBg
    g.fillRect(0, ROWS.ruler.y, width, ROWS.ruler.h)
    g.fillStyle = C.laneBg
    g.fillRect(0, ROWS.secciones.y, width, ROWS.secciones.h)
    g.fillStyle = C.laneAlt
    g.fillRect(0, ROWS.solos.y, width, ROWS.solos.h)
    g.fillStyle = C.rulerBg
    g.fillRect(0, ROWS.metro.y, width, ROWS.metro.h)

    // Fuera de la canción
    g.fillStyle = 'rgba(0,0,0,0.35)'
    if (x(0) > 0) g.fillRect(0, 0, x(0), TIMELINE_HEIGHT)
    if (x(s.durationMs) < width) g.fillRect(x(s.durationMs), 0, width - x(s.durationMs), TIMELINE_HEIGHT)

    this.drawLeadIn(s, x)
    this.drawGrid(s, x, viewEnd)
    this.drawWaveform(s, width)
    this.drawRuler(s, x, viewEnd)
    this.drawMarkers(s, x)
    this.drawLaneLabels()

    // Cabezal
    const px = x(s.playheadMs)
    g.fillStyle = C.playhead
    g.fillRect(Math.round(px) - 1, 0, 2, TIMELINE_HEIGHT)
    g.beginPath()
    g.moveTo(px - 6, 0)
    g.lineTo(px + 6, 0)
    g.lineTo(px, 8)
    g.closePath()
    g.fill()
  }

  private drawLeadIn(s: DrawState, x: (ms: number) => number): void {
    const g = this.ctx
    const { songStartMs, leadInMs } = s.beatmap.timing
    const x0 = x(songStartMs - leadInMs)
    const x1 = x(songStartMs)
    g.save()
    g.beginPath()
    g.rect(x0, ROWS.wave.y, x1 - x0, ROWS.metro.y + ROWS.metro.h - ROWS.wave.y)
    g.clip()
    g.fillStyle = 'rgba(255,102,170,0.08)'
    g.fillRect(x0, 0, x1 - x0, TIMELINE_HEIGHT)
    g.strokeStyle = 'rgba(255,102,170,0.16)'
    g.lineWidth = 1
    for (let i = x0 - TIMELINE_HEIGHT; i < x1; i += 12) {
      g.beginPath()
      g.moveTo(i, TIMELINE_HEIGHT)
      g.lineTo(i + TIMELINE_HEIGHT, 0)
      g.stroke()
    }
    g.fillStyle = C.accent
    g.font = '600 11px "Segoe UI", sans-serif'
    const label = 'CUENTA REGRESIVA · 5 s'
    // Pegado al borde derecho de la zona si el izquierdo queda fuera de pantalla.
    const labelX = Math.min(Math.max(x0 + 6, 96), x1 - g.measureText(label).width - 6)
    g.fillText(label, labelX, ROWS.wave.y + 14)
    // Números 5..1
    g.font = '700 16px "Segoe UI", sans-serif'
    for (let i = 0; i < leadInMs / 1000; i++) {
      const cx = x(songStartMs - leadInMs + i * 1000)
      g.fillText(String(Math.round(leadInMs / 1000) - i), cx + 4, ROWS.metro.y + 21)
    }
    g.restore()

    g.fillStyle = C.accent
    g.fillRect(Math.round(x1) - 1, 0, 2, TIMELINE_HEIGHT)
  }

  private drawGrid(s: DrawState, x: (ms: number) => number, viewEnd: number): void {
    const g = this.ctx
    const grid = s.beatmap.beatGrid()
    const spacing = (grid.intervalAt(s.scrollMs) / 1000) * s.zoom
    const sub = s.beatmap.metronome.subdivision
    const useSub = sub > 1 && spacing / sub >= 8
    const beats = grid.beatsBetween(Math.max(s.scrollMs, grid.startMs) - 1, viewEnd + 1, useSub ? sub : 1)
    const top = ROWS.wave.y
    const bottom = ROWS.metro.y + ROWS.metro.h
    g.font = '700 12px "Segoe UI", sans-serif'
    g.textAlign = 'center'
    for (const b of beats) {
      const isBar = b.beatInBar === 1 && b.sub === 0
      if (spacing < 5 && !isBar) continue
      const px = Math.round(x(b.timeMs)) + 0.5
      g.strokeStyle = isBar ? C.bar : b.sub > 0 ? C.sub : C.beat
      g.beginPath()
      g.moveTo(px, top)
      g.lineTo(px, bottom)
      g.stroke()
      // Carril del metrónomo: el conteo 1-2-3 del bot
      if (b.sub === 0 && spacing >= 14) {
        g.fillStyle = isBar ? C.accent : C.dim
        g.fillText(String(b.beatInBar), px, ROWS.metro.y + 20)
      } else if (b.sub === 0 && isBar) {
        g.fillStyle = C.accent
        g.fillRect(px - 1, ROWS.metro.y + 10, 2, 10)
      }
    }
    g.textAlign = 'left'
  }

  private drawWaveform(s: DrawState, width: number): void {
    const p = s.peaks
    if (!p) return
    const g = this.ctx
    const mid = ROWS.wave.y + ROWS.wave.h / 2
    const amp = ROWS.wave.h / 2 - 8
    const playX = TimelineRenderer.msToX(s.playheadMs, s)
    for (let px = 0; px < width; px++) {
      const ms0 = TimelineRenderer.xToMs(px, s)
      const ms1 = TimelineRenderer.xToMs(px + 1, s)
      if (ms1 < 0 || ms0 > s.durationMs) continue
      const b0 = Math.max(0, Math.floor((ms0 / 1000) * p.bucketsPerSecond))
      const b1 = Math.min(p.max.length, Math.max(b0 + 1, Math.floor((ms1 / 1000) * p.bucketsPerSecond)))
      let lo = 0
      let hi = 0
      for (let i = b0; i < b1; i++) {
        if (p.min[i] < lo) lo = p.min[i]
        if (p.max[i] > hi) hi = p.max[i]
      }
      g.fillStyle = px < playX ? C.wavePlayed : C.wave
      const y0 = mid - hi * amp
      g.fillRect(px, y0, 1, Math.max(1, (hi - lo) * amp))
    }
  }

  private drawRuler(s: DrawState, x: (ms: number) => number, viewEnd: number): void {
    const g = this.ctx
    const steps = [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60]
    const step = (steps.find((st) => st * s.zoom >= 80) ?? 60) * 1000
    g.font = '11px "Segoe UI", sans-serif'
    g.fillStyle = C.dim
    g.strokeStyle = C.dim
    for (let t = Math.floor(s.scrollMs / step) * step; t <= viewEnd; t += step) {
      if (t < 0) continue
      const px = Math.round(x(t)) + 0.5
      g.beginPath()
      g.moveTo(px, ROWS.ruler.h - 7)
      g.lineTo(px, ROWS.ruler.h)
      g.stroke()
      g.fillText(formatMs(t, step < 1000), px + 3, 15)
    }
    // Inicio y cambios de tempo
    g.font = '700 11px "Segoe UI", sans-serif'
    s.beatmap.timingPoints.forEach((tp, i) => {
      const px = x(tp.timeMs + s.beatmap.timing.offsetMs)
      const label = i === 0 ? `INICIO · ${tp.bpm} BPM · ${tp.beatsPerBar}/4` : `${tp.bpm} BPM · ${tp.beatsPerBar}/4`
      const w = g.measureText(label).width + 10
      g.fillStyle = i === 0 ? C.accent : C.tempo
      g.fillRect(px, 2, w, 18)
      if (i > 0) g.fillRect(Math.round(px) - 1, 0, 2, TIMELINE_HEIGHT)
      g.fillStyle = '#15131f'
      g.fillText(label, px + 5, 15)
    })
  }

  private drawMarkers(s: DrawState, x: (ms: number) => number): void {
    const g = this.ctx
    for (const m of s.beatmap.markers) {
      const row = ROWS[laneOf(m.type)]
      const x0 = x(m.startMs)
      const x1 = Math.max(x0 + 4, x(m.endMs))
      const y = row.y + 6
      const h = row.h - 12
      const color = markerColor(m, s.instruments)
      g.fillStyle = color
      g.globalAlpha = 0.85
      this.roundRect(x0, y, x1 - x0, h, 6)
      g.fill()
      g.globalAlpha = 1
      if (m.id === s.selectedId) {
        g.strokeStyle = '#ffffff'
        g.lineWidth = 2
        this.roundRect(x0, y, x1 - x0, h, 6)
        g.stroke()
        g.fillStyle = '#ffffff'
        g.fillRect(x0 - 2, y + h / 2 - 8, 4, 16)
        g.fillRect(x1 - 2, y + h / 2 - 8, 4, 16)
        g.lineWidth = 1
      }
      g.save()
      g.beginPath()
      g.rect(x0 + 6, y, Math.max(0, x1 - x0 - 12), h)
      g.clip()
      g.fillStyle = '#15131f'
      g.font = '700 12px "Segoe UI", sans-serif'
      g.fillText(m.label, x0 + 8, y + h / 2 + 4)
      const badges = `${m.announce ? '🔊' : ''}${m.countIn ? ` ${countInLabel(s.beatmap.beatGrid(), m.startMs)}` : ''}`
      if (badges) {
        const after = x0 + 8 + g.measureText(m.label).width + 18
        g.font = '700 11px "Segoe UI", sans-serif'
        g.fillText(badges, after, y + h / 2 + 4)
      }
      g.restore()
    }
  }

  private drawLaneLabels(): void {
    const g = this.ctx
    const labels: [string, number][] = [
      ['FORMA DE ONDA', ROWS.wave.y],
      ['SECCIONES', ROWS.secciones.y],
      ['SOLOS', ROWS.solos.y],
      ['METRÓNOMO', ROWS.metro.y]
    ]
    g.font = '700 9px "Segoe UI", sans-serif'
    for (const [text, y] of labels) {
      const w = g.measureText(text).width + 8
      g.fillStyle = 'rgba(19,17,29,0.85)'
      g.fillRect(0, y, w, 14)
      g.fillStyle = C.dim
      g.fillText(text, 4, y + 10)
    }
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number): void {
    const g = this.ctx
    g.beginPath()
    g.roundRect(x, y, w, h, r)
  }

  static hitTest(px: number, py: number, s: DrawState): Hit {
    const ms = TimelineRenderer.xToMs(px, s)
    for (const lane of ['secciones', 'solos'] as const) {
      const row = ROWS[lane]
      if (py < row.y || py >= row.y + row.h) continue
      const markers = s.beatmap.markers.filter((m) => laneOf(m.type) === lane)
      // Primero el seleccionado (para que sus bordes tengan prioridad).
      markers.sort((a, b) => (a.id === s.selectedId ? -1 : b.id === s.selectedId ? 1 : 0))
      for (const m of markers) {
        const x0 = TimelineRenderer.msToX(m.startMs, s)
        const x1 = Math.max(x0 + 4, TimelineRenderer.msToX(m.endMs, s))
        if (px < x0 - 5 || px > x1 + 5) continue
        if (Math.abs(px - x0) <= 6) return { kind: 'marker', id: m.id, edge: 'start' }
        if (Math.abs(px - x1) <= 6) return { kind: 'marker', id: m.id, edge: 'end' }
        return { kind: 'marker', id: m.id, edge: null }
      }
      return { kind: 'lane', lane, ms }
    }
    return { kind: 'time', ms }
  }
}
