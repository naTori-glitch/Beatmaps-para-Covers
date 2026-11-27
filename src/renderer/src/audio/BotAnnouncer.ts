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
    if (!this.enabled || typeof speechSynthesis === 'undefined') return
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    if (this.voice) u.voice = this.voice
    u.lang = this.voice?.lang ?? 'es-ES'
    u.rate = 1.1
    speechSynthesis.speak(u)
  }

  cancel(): void {
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  }
}
