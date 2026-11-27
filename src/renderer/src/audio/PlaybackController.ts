import type { Beatmap } from '@shared/domain/Beatmap'
import type { Marker } from '@shared/domain/types'
import { AudioEngine } from './AudioEngine'
import { BotAnnouncer } from './BotAnnouncer'
import { Metronome } from './Metronome'

/** El bot avisa con 2 pulsos de anticipación, para que dé tiempo a reaccionar. */
export const ANNOUNCE_LEAD_BEATS = 2
const LOOKAHEAD_MS = 200
const TICK_MS = 25

export interface Announcement {
  markerId: string
  text: string
  /** Momento real de la sección (no el del aviso). */
  startMs: number
}

/**
 * Orquesta audio + metrónomo + cuenta regresiva + bot.
 * El metrónomo usa el patrón "lookahead": cada 25 ms programa los clics de los próximos 200 ms.
 */
export class PlaybackController {
  readonly engine = new AudioEngine()
  readonly metronome = new Metronome(this.engine.ctx, this.engine.clickGain)
  readonly announcer = new BotAnnouncer()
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
    this.engine.seek(ms)
    this.scheduledUntilMs = ms
    this.lastTickMs = ms
    this.emit()
  }

  setRate(rate: number): void {
    this.metronome.cancelAll()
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
    const lead = leadInMs / 1000
    const t0 = this.engine.ctx.currentTime + 0.1
    for (let i = 0; i < Math.round(lead); i++) this.metronome.click(t0 + i, i === 0 ? 'accent' : 'count')
    this.countdownEndCtx = t0 + lead
    await this.engine.play(fromMs, t0 + lead)
    this.begin(fromMs)
  }

  private reset(): void {
    this.metronome.cancelAll()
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
    this.metronome.volume = b.metronome.volume
    const until = now + LOOKAHEAD_MS * this.engine.playbackRate
    if (until > this.scheduledUntilMs) {
      if (b.metronome.enabled && !this.markingStart) {
        const from = Math.max(this.scheduledUntilMs, now - 5)
        for (const beat of grid.beatsBetween(from, until, b.metronome.subdivision)) {
          const kind = beat.sub > 0 ? 'sub' : beat.beatInBar === 1 ? 'accent' : 'beat'
          this.metronome.click(this.engine.songMsToCtxTime(beat.timeMs), kind)
        }
      }
      this.scheduledUntilMs = until
    }

    // Bot: avisa ANNOUNCE_LEAD_BEATS pulsos antes de cada sección.
    for (const m of b.markers) {
      if (!m.announce) continue
      const at = m.startMs - grid.intervalAt(m.startMs) * ANNOUNCE_LEAD_BEATS
      if (at > this.lastTickMs && at <= now) {
        const text = this.announcementFor(m)
        this.announcement = { markerId: m.id, text, startMs: m.startMs }
        this.announcer.announce(text)
        this.emit()
      }
    }
    if (this.announcement && now > this.announcement.startMs + 2500) {
      this.announcement = null
      this.emit()
    }
    this.lastTickMs = now
  }

  private emit(): void {
    for (const fn of this.listeners) fn()
  }
}
