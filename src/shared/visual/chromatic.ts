/**
 * Cálculos del gráfico de pulsaciones cromático (sin dependencias del navegador, para poder probarlos).
 */

/** Tono de inicio (azul) y recorrido hasta el morado: azul → cian → verde → amarillo → naranja → rojo → magenta → morado. */
const HUE_START = 220
const HUE_SPAN = 295

/** Matiz (0-360) en la posición `t` del espectro (0 = azul, 1 = morado). */
export function spectrumHue(t: number): number {
  const clamped = Math.min(1, Math.max(0, t))
  return (((HUE_START - clamped * HUE_SPAN) % 360) + 360) % 360
}

export function spectrumColor(t: number, alpha = 1, lightness = 60): string {
  return `hsla(${spectrumHue(t).toFixed(1)}, 95%, ${lightness}%, ${alpha})`
}

/**
 * Empuje del pulso: 1 en reposo y un golpe que decae justo después de cada pulso del metrónomo.
 * El 1 del compás golpea más fuerte.
 */
export function beatPulse(msSinceBeat: number, accent: boolean): number {
  if (msSinceBeat < 0) return 1
  return 1 + (accent ? 0.75 : 0.4) * Math.exp(-msSinceBeat / 140)
}

/** Forma de huso: las líneas crecen hacia el reloj (centro) y se afinan en los bordes. */
export function spindle(distanceFromCenter: number): number {
  const d = Math.min(1, Math.max(0, distanceFromCenter))
  return 0.18 + 0.82 * Math.pow(Math.cos((d * Math.PI) / 2), 0.9)
}

/**
 * Índice de frecuencia (escala logarítmica) para una línea: graves junto al reloj, agudos hacia el borde.
 */
export function binFor(distanceFromCenter: number, binCount: number): number {
  const minBin = 2
  const maxBin = Math.max(minBin + 1, Math.floor(binCount * 0.6))
  const d = Math.min(1, Math.max(0, distanceFromCenter))
  return Math.min(binCount - 1, Math.round(minBin * Math.pow(maxBin / minBin, d)))
}

/** Número pseudoaleatorio estable por línea (para que los puntos no parpadeen al azar). */
export function seeded(i: number, salt: number): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453
  return x - Math.floor(x)
}
