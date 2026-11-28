/** El "bot": anuncia en voz alta las secciones (coro, solo de quena, ...) usando la voz del sistema. */
export class BotAnnouncer {
  enabled = true
  private voice: SpeechSynthesisVoice | null = null

  constructor() {
    if (typeof speechSynthesis === 'undefined') return
    const pick = () => {
      const voices = speechSynthesis.getVoices()
      this.voice = voices.find((v) => v.lang.toLowerCase().startsWith('es')) ?? voices[0] ?? null
    }
    pick()
    speechSynthesis.addEventListener('voiceschanged', pick)
  }

  announce(text: string): void {
    this.say(text, 1.1)
  }

  /** Un número del conteo: más rápido y fuerte, para que caiga encima del pulso. */
  count(word: string): void {
    this.say(word, 1.6)
  }

  private say(text: string, rate: number): void {
    if (!this.enabled || typeof speechSynthesis === 'undefined') return
    // Corta lo anterior: si algo va atrasado, el siguiente número sale a tiempo igualmente.
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    if (this.voice) u.voice = this.voice
    u.lang = this.voice?.lang ?? 'es-ES'
    u.rate = rate
    speechSynthesis.speak(u)
  }

  cancel(): void {
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  }
}
