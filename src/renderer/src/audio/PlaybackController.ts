import type { Beatmap } from '@shared/domain/Beatmap'
import { countInBeats } from '@shared/domain/countIn'
import type { Marker } from '@shared/domain/types'
import { noteBeats } from '@shared/score/music'
import { notesStartingBetween } from '@shared/score/Score'
import { playScoreNote } from '../score/playNote'
import { AudioEngine } from './AudioEngine'
import { BotAnnouncer } from './BotAnnouncer'
import { Metronome } from './Metronome'
import { NoteSynth } from './NoteSynth'

/** El bot avisa con 2 pulsos de anticipación, para que dé tiempo a reaccionar. */
export const ANNOUNCE_LEAD_BEATS = 2
const LOOKAHEAD_MS = 200
const TICK_MS = 25
/** La voz del sistema tarda un poco en empezar a sonar: el número se pide un poco antes del pulso. */
const SPEECH_EARLY_MS = 60

export interface Announcement {
  markerId: string
  text: string
  /** Momento real de la sección (no el del aviso). */
  startMs: number
  /** Número del conteo que está diciendo el bot (1, 2, 3, 4), si la sección tiene conteo. */
  count?: number
}

/**
 * Orquesta audio + metrónomo + cuenta regresiva + bot.
 * El metrónomo usa el patrón "lookahead": cada 25 ms programa los clics de los próximos 200 ms.
 */
export class PlaybackController {
  readonly engine = new AudioEngine()
  readonly metronome = new Metronome(this.engine.ctx, this.engine.clickGain)
  readonly announcer = new BotAnnouncer()
  /** Sintetizador de la partitura. */
  readonly synth = new NoteSynth(this.engine.ctx, this.engine.scoreGain)
  /** Si las notas de la partitura suenan durante la reproducción. */
  scoreSound = true
  announcement: Announcement | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private scheduledUntilMs = 0
  private lastTickMs = 0
  private countdownEndCtx = 0
  private markingStart = false
  private listeners = new Set<() => void>()

  constructor(
    private readonly getBeatmap: () => Beatmap | null,
    private readonly announcementFor: (m: Marker) => string
  ) {
    this.engine.onEnded = () => this.stopLoop()
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  get isPlaying(): boolean {
    return this.engine.isPlaying
  }

  get isMarkingStart(): boolean {
    return this.markingStart && this.engine.isPlaying
  }

  currentMs(): number {
    return this.engine.currentMs()
  }

  /** Segundos que faltan de la cuenta regresiva, o null si no hay cuenta en curso. */
  countdownLeft(): number | null {
    if (!this.engine.isPlaying) return null
    const left = this.countdownEndCtx - this.engine.ctx.currentTime
    return left > 0 ? left : null
  }

  async playFrom(ms: number): Promise<void> {
    this.reset()
    await this.engine.play(ms)
    this.begin(ms)
  }

  /** Cuenta regresiva de 5 s (un clic por segundo) y luego la canción desde el inicio marcado. */
  async playWithCountdown(): Promise<void> {
    const b = this.getBeatmap()
    if (!b) return
    await this.countdownThenPlay(b.timing.songStartMs, b.timing.leadInMs)
  }

  /**
   * Modo "marcar inicio": 5 s para prepararse y luego la canción desde 0.
   * El usuario pulsa I (o el botón) cuando empieza la música.
   */
  async startMarking(): Promise<void> {
    const b = this.getBeatmap()
    if (!b) return
    await this.countdownThenPlay(0, b.timing.leadInMs)
    this.markingStart = true
    this.emit()
  }

  /** Devuelve el instante actual para usarlo como inicio y sale del modo marcar. */
  confirmStart(): number {
    this.markingStart = false
    this.emit()
    return Math.max(0, Math.round(this.currentMs()))
  }

  pause(): void {
    this.engine.pause()
    this.reset()
    this.stopLoop()
  }

  seek(ms: number): void {
    this.metronome.cancelAll()
    this.synth.cancelAll()
    this.engine.seek(ms)
    this.scheduledUntilMs = ms
    this.lastTickMs = ms
    this.emit()
  }

  setRate(rate: number): void {
    this.metronome.cancelAll()
    this.synth.cancelAll()
    this.engine.setRate(rate)
    this.scheduledUntilMs = this.currentMs()
  }

  async dispose(): Promise<void> {
    this.stopLoop()
    this.announcer.cancel()
    this.listeners.clear()
    await this.engine.dispose()
  }

  private async countdownThenPlay(fromMs: number, leadInMs: number): Promise<void> {
    this.reset()
    if (this.engine.ctx.state === 'suspended') await this.engine.ctx.resume()
    this.syncMetronome(this.getBeatmap())
    const lead = leadInMs / 1000
    const t0 = this.engine.ctx.currentTime + 0.1
    for (let i = 0; i < Math.round(lead); i++) this.metronome.click(t0 + i, i === 0 ? 'accent' : 'count')
    this.countdownEndCtx = t0 + lead
    await this.engine.play(fromMs, t0 + lead)
    this.begin(fromMs)
  }

  private reset(): void {
    this.metronome.cancelAll()
    this.synth.cancelAll()
    this.announcer.cancel()
    this.countdownEndCtx = 0
    this.markingStart = false
    this.announcement = null
  }

  private begin(fromMs: number): void {
    this.scheduledUntilMs = fromMs
    this.lastTickMs = this.currentMs()
    if (!this.timer) this.timer = setInterval(() => this.tick(), TICK_MS)
    this.emit()
  }

  private stopLoop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.markingStart = false
    this.emit()
  }

  private tick(): void {
    if (!this.engine.isPlaying) {
      this.stopLoop()
      return
    }
    const b = this.getBeatmap()
    const now = this.currentMs()
    if (!b) return
    const grid = b.beatGrid()

    // Metrónomo
    this.syncMetronome(b)
    const until = now + LOOKAHEAD_MS * this.engine.playbackRate
    if (until > this.scheduledUntilMs) {
      const from = Math.max(this.scheduledUntilMs, now - 5)
      if (b.metronome.enabled && !this.markingStart) {
        for (const beat of grid.beatsBetween(from, until, b.metronome.subdivision)) {
          const kind = beat.sub > 0 ? 'sub' : beat.beatInBar === 1 ? 'accent' : 'beat'
          this.metronome.click(this.engine.songMsToCtxTime(beat.timeMs), kind)
        }
      }
      // Partitura: cada nota que empieza en esta ventana se programa con su duración real.
      if (this.scoreSound && !this.markingStart && b.score.tracks.length > 0) {
        const fromBeat = grid.beatAtTime(from)
        const toBeat = grid.beatAtTime(until)
        for (const track of b.score.tracks) {
          if (track.muted) continue
          for (const n of notesStartingBetween(track, fromBeat, toBeat)) {
            const startMs = grid.timeAtBeat(n.beat)
            const durSec = (grid.timeAtBeat(n.beat + noteBeats(n)) - startMs) / 1000 / this.engine.playbackRate
            playScoreNote(this.synth, track, n, this.engine.songMsToCtxTime(startMs), durSec)
          }
        }
      }
      this.scheduledUntilMs = until
    }

    // Bot: avisa ANNOUNCE_LEAD_BEATS pulsos antes de cada sección. Si la sección tiene conteo,
    // avisa un compás antes y luego cuenta "uno, dos, tres, cuatro" en los pulsos previos.
    const crossed = (at: number) => at > this.lastTickMs && at <= now
    const early = SPEECH_EARLY_MS * this.engine.playbackRate
    for (const m of b.markers) {
      const count = m.countIn ? countInBeats(grid, m.startMs) : []
      if (m.announce) {
        const at = m.startMs - grid.intervalAt(m.startMs) * (ANNOUNCE_LEAD_BEATS + count.length)
        if (crossed(at)) {
          const text = this.announcementFor(m)
          this.announcement = { markerId: m.id, text, startMs: m.startMs }
          this.announcer.announce(text)
          this.emit()
        }
      }
      for (const c of count) {
        if (!crossed(c.timeMs - early)) continue
        const text = m.announce ? this.announcementFor(m) : `Conteo: ${m.label}`
        this.announcement = { markerId: m.id, text, startMs: m.startMs, count: c.number }
        this.announcer.count(c.word)
        this.emit()
      }
    }
    if (this.announcement && now > this.announcement.startMs + 2500) {
      this.announcement = null
      this.emit()
    }
    this.lastTickMs = now
  }

  private syncMetronome(b: Beatmap | null): void {
    if (!b) return
    this.metronome.volume = b.metronome.volume
    this.metronome.sound = b.metronome.sound ?? 'electronico'
  }

  private emit(): void {
    for (const fn of this.listeners) fn()
  }
}
