import type { Instrument } from './types'

/** Catálogo inicial. Se carga en la tabla `instruments`; se amplía insertando filas. */
export const DEFAULT_INSTRUMENTS: Instrument[] = [
  // Andinos
  { key: 'quena', name: 'Quena', family: 'viento', origin: 'andino', color: '#38bdf8' },
  { key: 'zampona', name: 'Zampoña (siku)', family: 'viento', origin: 'andino', color: '#22d3ee' },
  { key: 'quenacho', name: 'Quenacho', family: 'viento', origin: 'andino', color: '#0ea5e9' },
  { key: 'pinkillo', name: 'Pinkillo', family: 'viento', origin: 'andino', color: '#67e8f9' },
  { key: 'tarka', name: 'Tarka', family: 'viento', origin: 'andino', color: '#7dd3fc' },
  { key: 'charango', name: 'Charango', family: 'cuerda', origin: 'andino', color: '#4ade80' },
  { key: 'bombo', name: 'Bombo', family: 'percusion', origin: 'andino', color: '#fb923c' },
  { key: 'tinya', name: 'Tinya', family: 'percusion', origin: 'andino', color: '#f97316' },
  { key: 'wankara', name: 'Wankara', family: 'percusion', origin: 'andino', color: '#fdba74' },
  // Generales
  { key: 'voz', name: 'Voz', family: 'voz', origin: 'general', color: '#f472b6' },
  { key: 'guitarra', name: 'Guitarra', family: 'cuerda', origin: 'general', color: '#a78bfa' },
  { key: 'bajo', name: 'Bajo', family: 'cuerda', origin: 'general', color: '#8b5cf6' },
  { key: 'violin', name: 'Violín', family: 'cuerda', origin: 'general', color: '#c084fc' },
  { key: 'bateria', name: 'Batería', family: 'percusion', origin: 'general', color: '#fbbf24' },
  { key: 'teclado', name: 'Teclado', family: 'teclado', origin: 'general', color: '#facc15' },
  { key: 'saxofon', name: 'Saxofón', family: 'viento', origin: 'general', color: '#2dd4bf' },
  { key: 'trompeta', name: 'Trompeta', family: 'viento', origin: 'general', color: '#14b8a6' }
]
