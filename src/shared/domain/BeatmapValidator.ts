import { SCORE_INSTRUMENT_KEYS, scoreInstrument } from '../score/instruments'
import { NOTE_VALUES } from '../score/music'
import { MAX_NOTES_PER_TRACK, MAX_TRACKS } from '../score/types'
import { MAX_BPM, MIN_BPM } from './Beatmap'
import { CLICK_SOUNDS, laneOf, MARKER_TYPES, MAX_METRONOME_VOLUME, type BeatmapData } from './types'

export interface ValidationError {
  path: string
  message: string
}

const MAX_MARKERS = 5000
const VALID_VALUES = new Set(NOTE_VALUES.map((v) => v.value))

/** Reglas de la partitura (data.score): instrumentos y notas válidos y dentro de los límites. */
function validateScore(data: BeatmapData, add: (path: string, message: string) => void): void {
  const score = data.score
  if (!score) return
  if (!Array.isArray(score.tracks)) {
    add('score.tracks', 'La partitura no tiene pistas válidas')
    return
  }
  if (score.tracks.length > MAX_TRACKS) add('score.tracks', `Máximo ${MAX_TRACKS} pistas en la partitura`)
  score.tracks.forEach((t, i) => {
    const p = `score.tracks[${i}]`
    if (!SCORE_INSTRUMENT_KEYS.has(t.instrument)) {
      add(`${p}.instrument`, `Instrumento de partitura desconocido: ${t.instrument}`)
      return
    }
    const def = scoreInstrument(t.instrument)
    if (!def.notations.includes(t.notation)) add(`${p}.notation`, `"${t.name}" no admite la notación ${t.notation}`)
    if (t.notes.length > MAX_NOTES_PER_TRACK) add(`${p}.notes`, `"${t.name}" supera las ${MAX_NOTES_PER_TRACK} notas`)
    const pieces = new Set((def.pieces ?? []).map((x) => x.key))
    // Un solo error por pista basta para avisar sin inundar la lista.
    const bad = t.notes.find((n) => {
      if (!Number.isFinite(n.beat) || n.beat < 0 || !VALID_VALUES.has(n.value)) return true
      if (n.rest) return false
      if (def.pieces) return !n.piece || !pieces.has(n.piece)
      return n.pitch === undefined || !Number.isInteger(n.pitch) || n.pitch < 0 || n.pitch > 127
    })
    if (bad) add(`${p}.notes`, `"${t.name}" tiene una nota inválida en el pulso ${bad.beat}`)
  })
}
const VALID_TYPES = new Set(MARKER_TYPES.map((t) => t.type))
const VALID_SOUNDS = new Set(CLICK_SOUNDS.map((c) => c.sound))

/** Reglas RF-18 y RF-23: se ejecutan en el main antes de guardar. */
export class BeatmapValidator {
  constructor(private readonly instrumentKeys: Set<string>) {}

  validate(data: BeatmapData, durationMs: number): ValidationError[] {
    const errors: ValidationError[] = []
    const add = (path: string, message: string) => errors.push({ path, message })
    const limit = durationMs > 0 ? durationMs : Number.POSITIVE_INFINITY

    if (!data.name?.trim()) add('name', 'El beatmap necesita un nombre')

    const { timing } = data
    if (timing.songStartMs < 0) add('timing.songStartMs', 'El inicio no puede ser negativo')
    if (timing.songStartMs > limit) add('timing.songStartMs', 'El inicio está después del final de la canción')

    if (data.timingPoints.length === 0) add('timingPoints', 'Debe haber al menos un timing point')
    data.timingPoints.forEach((tp, i) => {
      if (tp.bpm < MIN_BPM || tp.bpm > MAX_BPM) add(`timingPoints[${i}].bpm`, `El BPM debe estar entre ${MIN_BPM} y ${MAX_BPM}`)
      if (tp.beatsPerBar < 1 || tp.beatsPerBar > 12) add(`timingPoints[${i}].beatsPerBar`, 'El compás debe tener entre 1 y 12 tiempos')
      if (tp.timeMs > limit) add(`timingPoints[${i}].timeMs`, 'Cambio de tempo fuera de la canción')
    })
    if (data.timingPoints[0] && data.timingPoints[0].timeMs !== timing.songStartMs) {
      add('timingPoints[0].timeMs', 'El primer timing point debe coincidir con el inicio')
    }

    const { volume, sound } = data.metronome
    if (!(volume >= 0 && volume <= MAX_METRONOME_VOLUME)) add('metronome.volume', `El volumen del metrónomo debe estar entre 0 % y ${MAX_METRONOME_VOLUME * 100} %`)
    if (sound !== undefined && !VALID_SOUNDS.has(sound)) add('metronome.sound', `Sonido de metrónomo desconocido: ${sound}`)

    if (data.markers.length > MAX_MARKERS) add('markers', `Máximo ${MAX_MARKERS} marcadores por beatmap`)

    data.markers.forEach((m, i) => {
      const p = `markers[${i}]`
      if (!VALID_TYPES.has(m.type)) add(`${p}.type`, `Tipo de marcador desconocido: ${m.type}`)
      if (m.startMs < 0) add(`${p}.startMs`, 'Un marcador no puede empezar antes de 0')
      if (m.endMs < m.startMs) add(`${p}.endMs`, 'El final es anterior al inicio')
      if (m.endMs > limit) add(`${p}.endMs`, `"${m.label}" termina después del final de la canción`)
      if (m.type === 'solo' && !m.instrument) add(`${p}.instrument`, `El solo "${m.label}" necesita un instrumento`)
      if (m.instrument && !this.instrumentKeys.has(m.instrument)) add(`${p}.instrument`, `Instrumento desconocido: ${m.instrument}`)
    })

    validateScore(data, add)

    // Sin superposición dentro del mismo carril (secciones / solos).
    for (const lane of ['secciones', 'solos'] as const) {
      const inLane = data.markers.filter((m) => laneOf(m.type) === lane).sort((a, b) => a.startMs - b.startMs)
      for (let i = 1; i < inLane.length; i++) {
        if (inLane[i].startMs < inLane[i - 1].endMs) {
          add('markers', `"${inLane[i - 1].label}" y "${inLane[i].label}" se superponen en el carril de ${lane}`)
        }
      }
    }
    return errors
  }
}
