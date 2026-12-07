import type { Beatmap } from '@shared/domain/Beatmap'
import type { ScoreInstrument } from '@shared/score/instruments'
import {
  fretOf,
  grandStaffClef,
  noteBeats,
  noteName,
  spell,
  staffPosition,
  valueInfo,
  type Clef
} from '@shared/score/music'
import type { Notation, NoteValue, ScoreNote, ScoreTrack } from '@shared/score/types'
import { formatMs } from '../lib/format'
import { TIMELINE_HEIGHT, TimelineRenderer } from '../timeline/TimelineRenderer'

export const SCORE_HEIGHT = TIMELINE_HEIGHT
const RULER = 26
const GAP = 12 // distancia entre líneas del pentagrama
const HALF = GAP / 2
const CLEF_PANEL = 70
const CENTER = RULER + (SCORE_HEIGHT - RULER) / 2

const C = {
  bg: '#1b1828',
  rulerBg: '#13111d',
  staff: 'rgba(236,232,255,0.55)',
  bar: 'rgba(236,232,255,0.7)',
  beat: 'rgba(255,255,255,0.06)',
  ink: '#ece8ff',
  dim: '#6f6890',
  accent: '#ff66aa',
  selected: '#ff66aa',
  playing: '#66ccff',
  panel: 'rgba(19,17,29,0.94)'
}

export interface ScoreDrawState {
  beatmap: Beatmap
  track: ScoreTrack | null
  def: ScoreInstrument | null
  /** Desplazamiento nota real → escrita (ver scoreActions.writtenShift). */
  shift: number
  zoom: number
  scrollMs: number
  playheadMs: number
  playing: boolean
  durationMs: number
  selectedNoteId: string | null
  hover: StaffHit | null
  ghost: { value: NoteValue; rest: boolean; head: 'normal' | 'x' } | null
}

/** Dónde cae un clic dentro del pentagrama. */
export interface StaffHit {
  kind: 'staff'
  ms: number
  /** Posición en medios espacios desde la 1.ª línea del pentagrama correspondiente. */
  pos: number
  clef: Clef
  /** Cuerda (tablatura). */
  string: number
}

export type ScoreHit = StaffHit | { kind: 'note'; note: ScoreNote } | { kind: 'ruler'; ms: number }

// ---------- Geometría ----------

interface Layout {
  notation: Notation
  /** y de la 1.ª línea (inferior) de cada pentagrama. */
  bottom: Partial<Record<Clef | 'single', number>>
  strings: number
  tabTop: number
  tabGap: number
}

export function layoutFor(notation: Notation, def: ScoreInstrument | null): Layout {
  const l: Layout = { notation, bottom: {}, strings: 0, tabTop: 0, tabGap: 13 }
  switch (notation) {
    case 'grand':
      l.bottom.treble = CENTER - 22
      l.bottom.bass = CENTER + 64
      break
    case 'tab': {
      l.strings = def?.tuning?.length ?? 6
      l.tabTop = CENTER - ((l.strings - 1) * l.tabGap) / 2 - 8
      break
    }
    case 'bass':
      l.bottom.bass = CENTER + 2 * GAP
      break
    case 'alto':
      l.bottom.alto = CENTER + 2 * GAP
      break
    default:
      // treble, percussion, percussion1, slash: posiciones referidas a la clave de sol
      l.bottom.treble = CENTER + 2 * GAP
  }
  return l
}

const yAt = (bottom: number, pos: number): number => bottom - pos * HALF

/** Pentagrama y posición donde se dibuja una nota (o null si no aplica). */
function anchorOf(note: ScoreNote, track: ScoreTrack, def: ScoreInstrument, l: Layout, shift: number): { y: number; pos: number; clef: Clef; bottom: number } | null {
  const notation = track.notation
  if (notation === 'tab') return null
  if (note.rest || notation === 'slash') {
    const clef: Clef = notation === 'grand' ? 'treble' : notation === 'bass' ? 'bass' : notation === 'alto' ? 'alto' : 'treble'
    const bottom = l.bottom[clef]!
    return { y: yAt(bottom, 4), pos: 4, clef, bottom }
  }
  if (def.pieces) {
    const piece = def.pieces.find((p) => p.key === note.piece) ?? def.pieces[0]
    const bottom = l.bottom.treble!
    return { y: yAt(bottom, piece.pos), pos: piece.pos, clef: 'treble', bottom }
  }
  if (note.pitch === undefined) return null
  const written = note.pitch + shift
  const clef: Clef = notation === 'grand' ? grandStaffClef(written) : notation === 'bass' ? 'bass' : notation === 'alto' ? 'alto' : 'treble'
  const bottom = l.bottom[clef]!
  const pos = staffPosition(written, clef, note.spelling ?? 'sharp')
  return { y: yAt(bottom, pos), pos, clef, bottom }
}

// ---------- Dibujo ----------

export class ScoreRenderer {
  constructor(private readonly g: CanvasRenderingContext2D) {}

  draw(s: ScoreDrawState, width: number): void {
    const g = this.g
    const x = (ms: number) => TimelineRenderer.msToX(ms, s)
    const grid = s.beatmap.beatGrid()
    const viewEndMs = TimelineRenderer.xToMs(width, s)

    g.clearRect(0, 0, width, SCORE_HEIGHT)
    g.fillStyle = C.bg
    g.fillRect(0, 0, width, SCORE_HEIGHT)
    g.fillStyle = C.rulerBg
    g.fillRect(0, 0, width, RULER)

    // Fuera de la canción / cuenta regresiva
    g.fillStyle = 'rgba(0,0,0,0.35)'
    const songStartX = x(grid.startMs)
    if (songStartX > 0) g.fillRect(0, RULER, songStartX, SCORE_HEIGHT - RULER)
    if (x(s.durationMs) < width) g.fillRect(x(s.durationMs), RULER, width - x(s.durationMs), SCORE_HEIGHT - RULER)

    const notation: Notation = s.track?.notation ?? 'treble'
    const l = layoutFor(notation, s.def)
    const top = this.staffTop(l)
    const bottom = this.staffBottom(l)

    // Pulsos y compases
    const beats = grid.beatsBetween(Math.max(s.scrollMs, grid.startMs) - 1, viewEndMs + 1)
    const spacing = (grid.intervalAt(s.scrollMs) / 1000) * s.zoom
    g.font = '700 11px "Segoe UI", sans-serif'
    for (const b of beats) {
      const px = Math.round(x(b.timeMs)) + 0.5
      const isBar = b.beatInBar === 1
      if (isBar) {
        g.strokeStyle = C.bar
        g.lineWidth = 1.2
        g.beginPath()
        g.moveTo(px, top)
        g.lineTo(px, bottom)
        g.stroke()
        g.fillStyle = C.accent
        g.fillText(String(b.bar + 1), px + 3, 12)
      } else if (spacing > 10) {
        g.strokeStyle = C.beat
        g.lineWidth = 1
        g.beginPath()
        g.moveTo(px, top)
        g.lineTo(px, bottom)
        g.stroke()
      }
    }
    // Tiempo en la regla
    g.font = '10px "Segoe UI", sans-serif'
    g.fillStyle = C.dim
    const steps = [1, 2, 5, 10, 15, 30, 60]
    const step = (steps.find((st) => st * s.zoom >= 90) ?? 60) * 1000
    for (let t = Math.floor(s.scrollMs / step) * step; t <= viewEndMs; t += step) {
      if (t >= 0) g.fillText(formatMs(t, false), x(t) + 3, 23)
    }

    this.drawStaff(l, width)

    if (s.track && s.def) {
      const fromBeat = grid.beatAtTime(s.scrollMs) - 8
      const toBeat = grid.beatAtTime(viewEndMs) + 1
      const playBeat = s.playing ? grid.beatAtTime(s.playheadMs) : -1
      for (const n of s.track.notes) {
        if (n.beat < fromBeat || n.beat > toBeat) continue
        const x0 = x(grid.timeAtBeat(n.beat))
        const x1 = x(grid.timeAtBeat(n.beat + noteBeats(n)))
        const sounding = s.playing && playBeat >= n.beat && playBeat < n.beat + noteBeats(n)
        this.drawNote(n, s.track, s.def, l, s.shift, x0, x1, n.id === s.selectedNoteId, sounding)
      }
      if (s.hover && s.ghost && !s.playing) this.drawGhost(s, l)
    }

    this.drawClefPanel(l, s)

    // Cabezal
    const px = x(s.playheadMs)
    g.fillStyle = '#ffffff'
    g.fillRect(Math.round(px) - 1, 0, 2, SCORE_HEIGHT)
    g.beginPath()
    g.moveTo(px - 6, 0)
    g.lineTo(px + 6, 0)
    g.lineTo(px, 8)
    g.closePath()
    g.fill()

    if (!s.track) {
      g.fillStyle = C.panel
      g.fillRect(width / 2 - 260, CENTER - 26, 520, 52)
      g.fillStyle = C.ink
      g.font = '600 14px "Segoe UI", sans-serif'
      g.textAlign = 'center'
      g.fillText('Agrega un instrumento en el panel de abajo para empezar la partitura', width / 2, CENTER + 5)
      g.textAlign = 'left'
    }
  }

  private staffTop(l: Layout): number {
    if (l.notation === 'tab') return l.tabTop
    if (l.notation === 'percussion1') return yAt(l.bottom.treble!, 4) - 12
    return Math.min(...Object.values(l.bottom).map((b) => yAt(b!, 8)))
  }

  private staffBottom(l: Layout): number {
    if (l.notation === 'tab') return l.tabTop + (l.strings - 1) * l.tabGap
    if (l.notation === 'percussion1') return yAt(l.bottom.treble!, 4) + 12
    return Math.max(...Object.values(l.bottom).map((b) => b!))
  }

  private drawStaff(l: Layout, width: number): void {
    const g = this.g
    g.strokeStyle = C.staff
    g.lineWidth = 1
    const line = (y: number) => {
      g.beginPath()
      g.moveTo(0, Math.round(y) + 0.5)
      g.lineTo(width, Math.round(y) + 0.5)
      g.stroke()
    }
    if (l.notation === 'tab') {
      for (let i = 0; i < l.strings; i++) line(l.tabTop + i * l.tabGap)
      return
    }
    if (l.notation === 'percussion1') {
      line(yAt(l.bottom.treble!, 4))
      return
    }
    for (const b of Object.values(l.bottom)) for (let i = 0; i < 5; i++) line(yAt(b!, i * 2))
  }

  private drawClefPanel(l: Layout, s: ScoreDrawState): void {
    const g = this.g
    g.fillStyle = C.panel
    g.fillRect(0, RULER, CLEF_PANEL, SCORE_HEIGHT - RULER)
    g.strokeStyle = C.staff
    g.lineWidth = 1
    g.fillStyle = C.ink
    if (l.notation === 'tab') {
      g.font = '800 13px "Segoe UI", sans-serif'
      g.textAlign = 'center'
      const mid = l.tabTop + ((l.strings - 1) * l.tabGap) / 2
      ;['T', 'A', 'B'].forEach((ch, i) => g.fillText(ch, 22, mid - 13 + i * 15))
      // Afinación de cada cuerda
      g.font = '600 9px "Segoe UI", sans-serif'
      g.fillStyle = C.dim
      s.def?.tuning?.forEach((open, i) => g.fillText(noteName(open).replace(/\d+$/, ''), 52, l.tabTop + i * l.tabGap + 3))
      g.textAlign = 'left'
    } else if (l.notation === 'percussion' || l.notation === 'percussion1') {
      const b = l.bottom.treble!
      const y0 = l.notation === 'percussion1' ? yAt(b, 4) - 9 : yAt(b, 6)
      const y1 = l.notation === 'percussion1' ? yAt(b, 4) + 9 : yAt(b, 2)
      g.fillRect(18, y0, 4, y1 - y0)
      g.fillRect(26, y0, 4, y1 - y0)
    } else {
      for (const [clef, bottom] of Object.entries(l.bottom) as [Clef, number][]) this.drawClef(clef, bottom, s)
      if (l.notation === 'grand') {
        // Llave del sistema de piano
        g.lineWidth = 3
        g.beginPath()
        g.moveTo(8, yAt(l.bottom.treble!, 8))
        g.lineTo(8, l.bottom.bass!)
        g.stroke()
      }
    }
    // Nombre de la pista
    if (s.track) {
      g.font = '700 10px "Segoe UI", sans-serif'
      g.fillStyle = s.def?.color ?? C.ink
      const name = s.track.name.length > 11 ? `${s.track.name.slice(0, 10)}…` : s.track.name
      g.fillText(name, 4, RULER + 14)
    }
  }

  private drawClef(clef: Clef, bottom: number, s: ScoreDrawState): void {
    const g = this.g
    g.fillStyle = C.ink
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    if (clef === 'treble') {
      g.font = '62px "Segoe UI Symbol", "Noto Music", serif'
      g.fillText('𝄞', 36, yAt(bottom, 2) + 18)
      const octave = s.def?.writtenOctave
      if (octave === 12) {
        g.font = '700 11px "Segoe UI", sans-serif'
        g.fillText('8', 33, bottom + 34)
      }
    } else if (clef === 'bass') {
      g.font = '48px "Segoe UI Symbol", "Noto Music", serif'
      g.fillText('𝄢', 34, yAt(bottom, 6) + 13)
    } else {
      g.font = '52px "Segoe UI Symbol", "Noto Music", serif'
      g.fillText('𝄡', 34, yAt(bottom, 4) + 18)
    }
    g.textAlign = 'left'
  }

  private drawNote(n: ScoreNote, track: ScoreTrack, def: ScoreInstrument, l: Layout, shift: number, x0: number, x1: number, selected: boolean, sounding: boolean): void {
    const g = this.g
    const color = selected ? C.selected : sounding ? C.playing : C.ink
    const x = x0 + 7

    if (track.notation === 'tab' && !n.rest) {
      const pos = def.tuning ? fretOf(n, def.tuning) : null
      if (!pos) return
      const y = l.tabTop + pos.string * l.tabGap
      this.underlay(x0, x1, y, def.color, sounding)
      g.font = '700 12px "Segoe UI", sans-serif'
      const label = String(pos.fret)
      const w = g.measureText(label).width + 6
      g.fillStyle = selected ? C.selected : sounding ? C.playing : '#1b1828'
      g.fillRect(x - w / 2, y - 7, w, 14)
      g.fillStyle = selected || sounding ? '#15131f' : C.ink
      g.textAlign = 'center'
      g.fillText(label, x, y + 4)
      g.textAlign = 'left'
      // Ritmo debajo de la tablatura
      const below = l.tabTop + (l.strings - 1) * l.tabGap + 6
      this.stemAndFlags(x, below, below + 18, n.value, false, color)
      this.dots(x + 4, below + 4, n.dots ?? 0, color)
      return
    }

    const a = anchorOf(n, track, def, l, shift)
    if (!a) return
    this.underlay(x0, x1, a.y, def.color, sounding)

    if (n.rest) {
      this.rest(x, a.bottom, n.value, color)
      this.dots(x + 9, yAt(a.bottom, 5), n.dots ?? 0, color)
      if (n.triplet) this.tripletMark(x, yAt(a.bottom, 10), color)
      return
    }

    this.ledgers(x, a.bottom, a.pos)
    const piece = def.pieces?.find((p) => p.key === n.piece)
    const hollow = n.value === 'w' || n.value === 'h'
    if (track.notation === 'slash') {
      g.strokeStyle = color
      g.lineWidth = 4
      g.beginPath()
      g.moveTo(x - 5, a.y + 5)
      g.lineTo(x + 5, a.y - 5)
      g.stroke()
    } else if (piece && piece.head !== 'normal') {
      this.specialHead(x, a.y, piece.head, color)
    } else {
      this.head(x, a.y, hollow, color, sounding)
    }

    // Alteración
    if (n.pitch !== undefined && !def.pieces && track.notation !== 'slash') {
      const acc = spell(n.pitch + shift, n.spelling ?? 'sharp').acc
      if (acc !== 0) {
        g.fillStyle = color
        g.font = '16px "Segoe UI Symbol", serif'
        g.textAlign = 'center'
        g.fillText(acc > 0 ? '♯' : '♭', x - 13, a.y + 5)
        g.textAlign = 'left'
      }
    }

    if (n.value !== 'w') {
      const up = a.pos < 4
      const sx = up ? x + 6 : x - 6
      this.stemAndFlags(sx, a.y, up ? a.y - 40 : a.y + 40, n.value, up, color)
    }
    this.dots(x + 12, a.pos % 2 === 0 ? a.y - HALF : a.y, n.dots ?? 0, color)
    if (n.triplet) this.tripletMark(x, a.pos < 4 ? a.y - 50 : a.y + 54, color)
  }

  /** Barra de duración detrás de la nota (notación proporcional: se ve cuánto dura). */
  private underlay(x0: number, x1: number, y: number, color: string, sounding: boolean): void {
    const g = this.g
    g.fillStyle = color
    g.globalAlpha = sounding ? 0.5 : 0.18
    g.fillRect(x0, y - 4, Math.max(4, x1 - x0 - 1), 8)
    g.globalAlpha = 1
  }

  private head(x: number, y: number, hollow: boolean, color: string, glow: boolean): void {
    const g = this.g
    g.save()
    if (glow) {
      g.shadowColor = C.playing
      g.shadowBlur = 12
    }
    g.beginPath()
    g.ellipse(x, y, 7, 5, -0.35, 0, Math.PI * 2)
    if (hollow) {
      g.strokeStyle = color
      g.lineWidth = 2
      g.stroke()
    } else {
      g.fillStyle = color
      g.fill()
    }
    g.restore()
  }

  private specialHead(x: number, y: number, head: 'x' | 'xo' | 'triangle' | 'diamond' | 'normal', color: string): void {
    const g = this.g
    g.strokeStyle = color
    g.fillStyle = color
    g.lineWidth = 2
    if (head === 'triangle') {
      g.beginPath()
      g.moveTo(x, y - 5)
      g.lineTo(x + 5, y + 4)
      g.lineTo(x - 5, y + 4)
      g.closePath()
      g.fill()
      return
    }
    if (head === 'diamond') {
      g.beginPath()
      g.moveTo(x, y - 5)
      g.lineTo(x + 5, y)
      g.lineTo(x, y + 5)
      g.lineTo(x - 5, y)
      g.closePath()
      g.fill()
      return
    }
    g.beginPath()
    g.moveTo(x - 4.5, y - 4.5)
    g.lineTo(x + 4.5, y + 4.5)
    g.moveTo(x + 4.5, y - 4.5)
    g.lineTo(x - 4.5, y + 4.5)
    g.stroke()
    if (head === 'xo') {
      g.lineWidth = 1.5
      g.beginPath()
      g.arc(x, y - 11, 3.5, 0, Math.PI * 2)
      g.stroke()
    }
  }

  private stemAndFlags(sx: number, y0: number, y1: number, value: NoteValue, up: boolean, color: string): void {
    const g = this.g
    if (value === 'w') return
    g.strokeStyle = color
    g.lineWidth = 1.5
    g.beginPath()
    g.moveTo(sx, y0)
    g.lineTo(sx, y1)
    g.stroke()
    const flags = value === '8' ? 1 : value === '16' ? 2 : value === '32' ? 3 : 0
    g.lineWidth = 2
    for (let i = 0; i < flags; i++) {
      const fy = up ? y1 + i * 6 : y1 - i * 6
      const dir = up ? 1 : -1
      g.beginPath()
      g.moveTo(sx, fy)
      g.quadraticCurveTo(sx + 9, fy + dir * 6, sx + 7, fy + dir * 14)
      g.stroke()
    }
  }

  private dots(x: number, y: number, count: number, color: string): void {
    const g = this.g
    g.fillStyle = color
    for (let i = 0; i < count; i++) {
      g.beginPath()
      g.arc(x + i * 5, y, 1.8, 0, Math.PI * 2)
      g.fill()
    }
  }

  private tripletMark(x: number, y: number, color: string): void {
    const g = this.g
    g.fillStyle = color
    g.font = 'italic 700 11px "Segoe UI", sans-serif'
    g.textAlign = 'center'
    g.fillText('3', x, y)
    g.textAlign = 'left'
  }

  private rest(x: number, bottom: number, value: NoteValue, color: string): void {
    const g = this.g
    g.fillStyle = color
    if (value === 'w') {
      g.fillRect(x - 6, yAt(bottom, 6), 12, 5)
      return
    }
    if (value === 'h') {
      g.fillRect(x - 6, yAt(bottom, 4) - 5, 12, 5)
      return
    }
    g.font = '30px "Segoe UI Symbol", "Noto Music", serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(valueInfo(value).restGlyph, x, yAt(bottom, 4))
    g.textBaseline = 'alphabetic'
    g.textAlign = 'left'
  }

  private ledgers(x: number, bottom: number, pos: number): void {
    const g = this.g
    g.strokeStyle = C.staff
    g.lineWidth = 1.2
    const draw = (p: number) => {
      const y = Math.round(yAt(bottom, p)) + 0.5
      g.beginPath()
      g.moveTo(x - 12, y)
      g.lineTo(x + 12, y)
      g.stroke()
    }
    for (let p = -2; p >= pos; p -= 2) draw(p)
    for (let p = 10; p <= pos; p += 2) draw(p)
  }

  private drawGhost(s: ScoreDrawState, l: Layout): void {
    const g = this.g
    const h = s.hover!
    const grid = s.beatmap.beatGrid()
    const x = TimelineRenderer.msToX(grid.timeAtBeat(grid.beatAtTime(h.ms)), s) + 7
    g.globalAlpha = 0.45
    if (l.notation === 'tab') {
      const y = l.tabTop + h.string * l.tabGap
      g.fillStyle = C.accent
      g.fillRect(x - 7, y - 7, 14, 14)
    } else {
      const bottom = l.bottom[h.clef] ?? l.bottom.treble!
      const y = yAt(bottom, h.pos)
      if (s.ghost!.rest) this.rest(x, bottom, s.ghost!.value, C.accent)
      else if (s.ghost!.head === 'x') this.specialHead(x, y, 'x', C.accent)
      else this.head(x, y, s.ghost!.value === 'w' || s.ghost!.value === 'h', C.accent, false)
    }
    g.globalAlpha = 1
  }

  // ---------- Interacción ----------

  static hitTest(px: number, py: number, s: ScoreDrawState): ScoreHit {
    const ms = TimelineRenderer.xToMs(px, s)
    if (py < RULER) return { kind: 'ruler', ms }
    const notation: Notation = s.track?.notation ?? 'treble'
    const l = layoutFor(notation, s.def)
    const grid = s.beatmap.beatGrid()

    // ¿Sobre una nota existente?
    if (s.track && s.def) {
      let found: ScoreNote | null = null
      for (const n of s.track.notes) {
        const nx = TimelineRenderer.msToX(grid.timeAtBeat(n.beat), s) + 7
        if (Math.abs(px - nx) > 8) continue
        let ny: number
        if (notation === 'tab' && !n.rest) {
          const f = s.def.tuning ? fretOf(n, s.def.tuning) : null
          if (!f) continue
          ny = l.tabTop + f.string * l.tabGap
        } else {
          const a = anchorOf(n, s.track, s.def, l, s.shift)
          if (!a) continue
          ny = a.y
        }
        if (Math.abs(py - ny) <= 7) found = n
      }
      if (found) return { kind: 'note', note: found }
    }

    // Lugar vacío del pentagrama
    if (notation === 'tab') {
      const string = Math.max(0, Math.min(l.strings - 1, Math.round((py - l.tabTop) / l.tabGap)))
      return { kind: 'staff', ms, pos: 0, clef: 'treble', string }
    }
    let clef: Clef = notation === 'bass' ? 'bass' : notation === 'alto' ? 'alto' : 'treble'
    if (notation === 'grand') clef = py < (l.bottom.treble! + yAt(l.bottom.bass!, 8)) / 2 ? 'treble' : 'bass'
    const bottom = l.bottom[clef]!
    const pos = Math.max(-8, Math.min(18, Math.round((bottom - py) / HALF)))
    return { kind: 'staff', ms, pos, clef, string: 0 }
  }
}
