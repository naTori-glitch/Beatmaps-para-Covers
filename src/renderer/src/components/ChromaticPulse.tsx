import { useEffect, useRef } from 'react'
import { beatPulse, binFor, seeded, spectrumColor, spindle } from '@shared/visual/chromatic'
import { useEditor } from '../editor/editorStore'

/** Separación entre líneas en píxeles. */
const SPACING = 5
type Side = 'left' | 'right'

interface SideState {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  levels: Float32Array
}

/**
 * Gráfico de pulsaciones en forma de ondas cromáticas, a ambos lados del reloj.
 * El espectro de color es continuo: izquierda azul → cian → verde → amarillo,
 * derecha naranja → rojo → magenta → morado.
 * Reproduciendo: las líneas siguen las frecuencias de la canción (graves junto al reloj)
 * y golpean en cada pulso del metrónomo. En pausa: una onda suave con la forma de la canción.
 */
export function ChromaticPulse() {
  const leftRef = useRef<HTMLCanvasElement>(null)
  const rightRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const sides: Record<Side, SideState | null> = { left: null, right: null }
    const setup = (side: Side, canvas: HTMLCanvasElement | null) => {
      if (!canvas) return
      const ctx = canvas.getContext('2d')!
      sides[side] = { canvas, ctx, width: 0, height: 0, levels: new Float32Array(0) }
    }
    setup('left', leftRef.current)
    setup('right', rightRef.current)

    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      for (const s of Object.values(sides)) {
        if (!s) continue
        const w = s.canvas.clientWidth
        const h = s.canvas.clientHeight
        s.width = w
        s.height = h
        s.canvas.width = Math.floor(w * dpr)
        s.canvas.height = Math.floor(h * dpr)
        s.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        const n = Math.max(2, Math.floor(w / SPACING))
        if (s.levels.length !== n) s.levels = new Float32Array(n)
      }
    }
    const ro = new ResizeObserver(resize)
    if (leftRef.current) ro.observe(leftRef.current)
    if (rightRef.current) ro.observe(rightRef.current)
    resize()

    let freq: Uint8Array<ArrayBuffer> | null = null
    let raf = 0

    const frame = (now: number) => {
      const st = useEditor.getState()
      const pb = st.playback
      const playing = !!pb?.isPlaying
      const songMs = playing ? pb!.currentMs() : st.playheadMs

      // Frecuencias de la música
      if (playing && pb) {
        const an = pb.engine.analyser
        if (!freq || freq.length !== an.frequencyBinCount) freq = new Uint8Array(an.frequencyBinCount)
        an.getByteFrequencyData(freq)
      }

      // Pulso del metrónomo (solo después del inicio de la canción)
      let pulse = 1
      if (playing && st.beatmap) {
        const grid = st.beatmap.beatGrid()
        if (songMs >= grid.startMs) {
          const beat = grid.beatAt(songMs)
          pulse = beatPulse(songMs - beat.timeMs, beat.beatInBar === 1)
        }
      }

      // En pausa: forma suave tomada de la forma de onda alrededor del cabezal.
      const peaks = st.peaks
      const idleAt = (d: number, i: number): number => {
        let amp = 0.3
        if (peaks && peaks.max.length) {
          const b = Math.floor(((songMs + (d - 0.5) * 3000) / 1000) * peaks.bucketsPerSecond)
          const k = Math.min(peaks.max.length - 1, Math.max(0, b))
          amp = Math.min(1, (peaks.max[k] - peaks.min[k]) * 0.9 + 0.12)
        }
        const breathe = 0.78 + 0.22 * Math.sin(now / 900 + i * 0.35)
        return amp * 0.55 * breathe
      }

      for (const side of ['left', 'right'] as const) {
        const s = sides[side]
        if (!s || s.width === 0) continue
        const { ctx, width: w, height: h, levels } = s
        const n = levels.length
        const mid = h / 2
        const maxH = mid - 8
        ctx.clearRect(0, 0, w, h)
        ctx.globalCompositeOperation = 'lighter'

        for (let i = 0; i < n; i++) {
          const x = (i + 0.5) * (w / n)
          // d: 0 junto al reloj, 1 en el borde exterior
          const d = side === 'left' ? 1 - i / (n - 1) : i / (n - 1)
          // posición global en el espectro (0 = azul, extremo izquierdo; 1 = morado, extremo derecho)
          const g = side === 'left' ? (i / (n - 1)) * 0.5 : 0.5 + (i / (n - 1)) * 0.5

          let target: number
          if (playing && freq) {
            const bin = binFor(d, freq.length) + (side === 'right' ? 1 : 0)
            const v = (freq[bin] / 255) * (1 + d * 0.9)
            const jitter = 0.8 + 0.2 * Math.sin(now / 140 + seeded(i, side === 'left' ? 1 : 2) * 6.28)
            target = Math.min(1, Math.pow(v, 1.25) * jitter)
          } else {
            target = idleAt(d, i)
          }
          // Sube rápido y baja suave, como un medidor de audio.
          const prev = levels[i]
          levels[i] = prev + (target - prev) * (target > prev ? 0.45 : 0.12)

          const amp = Math.min(1.15, levels[i] * spindle(d) * pulse)
          const bh = Math.max(1.5, amp * maxH)
          const color = spectrumColor(g)

          // Resplandor + línea
          ctx.strokeStyle = spectrumColor(g, 0.16)
          ctx.lineWidth = 5
          ctx.beginPath()
          ctx.moveTo(x, mid - bh)
          ctx.lineTo(x, mid + bh)
          ctx.stroke()
          ctx.strokeStyle = color
          ctx.lineWidth = 1.6
          ctx.beginPath()
          ctx.moveTo(x, mid - bh)
          ctx.lineTo(x, mid + bh)
          ctx.stroke()

          // Puntos flotantes por encima y por debajo (como gotas de sonido)
          const r = seeded(i, side === 'left' ? 3 : 4)
          if (r < 0.38) {
            const dots = 1 + Math.floor(seeded(i, 5) * 3)
            ctx.fillStyle = spectrumColor(g, Math.min(1, 0.35 + amp * 0.9), 66)
            for (let k = 0; k < dots; k++) {
              const gap = 5 + (k + 1) * (5 + seeded(i, 6 + k) * 9) * (0.6 + amp)
              const radius = 1 + seeded(i, 9 + k) * 1.6 * (0.7 + amp * 0.6)
              for (const y of [mid - bh - gap, mid + bh + gap]) {
                if (y < radius || y > h - radius) continue
                ctx.beginPath()
                ctx.arc(x, y, radius, 0, Math.PI * 2)
                ctx.fill()
              }
            }
          }
        }
        ctx.globalCompositeOperation = 'source-over'
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  return (
    <>
      <canvas ref={leftRef} className="pulse-waves left" data-testid="pulse-left" aria-hidden="true" />
      <canvas ref={rightRef} className="pulse-waves right" data-testid="pulse-right" aria-hidden="true" />
    </>
  )
}
