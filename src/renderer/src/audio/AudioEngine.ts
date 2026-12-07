/**
 * Reproducción de la canción con Web Audio. El tiempo de la canción se calcula a partir del
 * reloj de AudioContext, así el metrónomo y los anuncios quedan sincronizados con el audio.
 */
export class AudioEngine {
  readonly ctx: AudioContext
  readonly musicGain: GainNode
  readonly clickGain: GainNode
  /** Salida de las notas de la partitura (también pasa por el analizador: el gráfico reacciona a ellas). */
  readonly scoreGain: GainNode
  /** Analiza la música (sin el metrónomo) para el gráfico de pulsaciones. */
  readonly analyser: AnalyserNode
  private buffer: AudioBuffer | null = null
  private source: AudioBufferSourceNode | null = null
  private startCtxTime = 0
  private startPosMs = 0
  private rate = 1
  private playing = false
  onEnded: (() => void) | null = null

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' })
    this.musicGain = this.ctx.createGain()
    this.clickGain = this.ctx.createGain()
    this.analyser = this.ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.72
    // música → analizador → salida (el analizador deja pasar el audio sin cambiarlo)
    this.musicGain.connect(this.analyser)
    this.analyser.connect(this.ctx.destination)
    this.clickGain.connect(this.ctx.destination)
    this.scoreGain = this.ctx.createGain()
    this.scoreGain.gain.value = 0.9
    this.scoreGain.connect(this.analyser)
  }

  async load(bytes: ArrayBuffer): Promise<AudioBuffer> {
    this.stop()
    this.buffer = await this.ctx.decodeAudioData(bytes)
    this.startPosMs = 0
    return this.buffer
  }

  get audioBuffer(): AudioBuffer | null {
    return this.buffer
  }

  get durationMs(): number {
    return this.buffer ? this.buffer.duration * 1000 : 0
  }

  get isPlaying(): boolean {
    return this.playing
  }

  get playbackRate(): number {
    return this.rate
  }

  /**
   * Reproduce desde `fromMs`. Si `atCtxTime` está en el futuro, el audio arranca más tarde
   * y mientras tanto `currentMs()` es menor que `fromMs` (así funciona la cuenta regresiva).
   */
  async play(fromMs: number, atCtxTime?: number): Promise<void> {
    if (!this.buffer) return
    if (this.ctx.state === 'suspended') await this.ctx.resume()
    this.stopSource()
    const at = Math.max(this.ctx.currentTime, atCtxTime ?? this.ctx.currentTime)
    const offset = Math.max(0, Math.min(fromMs, this.durationMs)) / 1000
    const src = this.ctx.createBufferSource()
    src.buffer = this.buffer
    src.playbackRate.value = this.rate
    src.connect(this.musicGain)
    src.onended = () => {
      if (this.source !== src) return
      this.playing = false
      this.startPosMs = this.durationMs
      this.source = null
      this.onEnded?.()
    }
    src.start(at, offset)
    this.source = src
    this.startCtxTime = at
    this.startPosMs = fromMs
    this.playing = true
  }

  pause(): void {
    if (!this.playing) return
    const pos = this.currentMs()
    this.stopSource()
    this.playing = false
    this.startPosMs = Math.max(0, pos)
  }

  stop(): void {
    this.stopSource()
    this.playing = false
  }

  seek(ms: number): void {
    const clamped = Math.max(0, Math.min(ms, this.durationMs))
    if (this.playing) void this.play(clamped)
    else this.startPosMs = clamped
  }

  setRate(rate: number): void {
    const wasPlaying = this.playing
    const pos = this.currentMs()
    this.rate = rate
    if (wasPlaying && pos >= 0) void this.play(pos)
  }

  currentMs(): number {
    if (!this.playing) return this.startPosMs
    return this.startPosMs + (this.ctx.currentTime - this.startCtxTime) * 1000 * this.rate
  }

  /** Convierte un tiempo de la canción al reloj de AudioContext (para programar clics). */
  songMsToCtxTime(ms: number): number {
    return this.startCtxTime + (ms - this.startPosMs) / 1000 / this.rate
  }

  async dispose(): Promise<void> {
    this.stop()
    await this.ctx.close()
  }

  private stopSource(): void {
    if (!this.source) return
    const src = this.source
    this.source = null
    try {
      src.stop()
    } catch {
      /* ya detenido */
    }
    src.disconnect()
  }
}
