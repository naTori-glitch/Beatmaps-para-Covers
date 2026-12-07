import { clampMidi, isPercussionNotation, noteBeats } from './music'
import { scoreInstrument } from './instruments'
import type { ScoreData, ScoreNote, ScoreTrack } from './types'

/** Operaciones puras sobre la partitura: cada una devuelve una copia nueva (para deshacer/rehacer). */

export const emptyScore = (): ScoreData => ({ tracks: [] })

const EPS = 1e-6
const sortNotes = (notes: ScoreNote[]): ScoreNote[] =>
  [...notes].sort((a, b) => a.beat - b.beat || (a.pitch ?? 0) - (b.pitch ?? 0))

const mapTrack = (score: ScoreData, trackId: string, fn: (t: ScoreTrack) => ScoreTrack): ScoreData => ({
  ...score,
  tracks: score.tracks.map((t) => (t.id === trackId ? fn(t) : t))
})

export function addTrack(score: ScoreData, instrumentKey: string, id: string): ScoreData {
  const def = scoreInstrument(instrumentKey)
  const same = score.tracks.filter((t) => t.instrument === def.key).length
  const track: ScoreTrack = {
    id,
    instrument: def.key,
    name: same > 0 ? `${def.name} ${same + 1}` : def.name,
    notation: def.notation,
    transposing: true,
    volume: 0.8,
    muted: false,
    notes: []
  }
  return { ...score, tracks: [...score.tracks, track] }
}

export function updateTrack(score: ScoreData, trackId: string, patch: Partial<Omit<ScoreTrack, 'id' | 'notes' | 'instrument'>>): ScoreData {
  return mapTrack(score, trackId, (t) => ({ ...t, ...patch }))
}

export function removeTrack(score: ScoreData, trackId: string): ScoreData {
  return { ...score, tracks: score.tracks.filter((t) => t.id !== trackId) }
}

/** ¿Es el mismo "sonido" (misma altura o mismo elemento de percusión)? */
const sameVoice = (a: ScoreNote, b: ScoreNote): boolean =>
  a.piece !== undefined || b.piece !== undefined ? a.piece === b.piece : a.pitch === b.pitch

/**
 * Agrega una nota. Si ya hay una igual (misma altura o elemento) en ese pulso, la reemplaza.
 * Un silencio reemplaza todo lo que empieza en ese pulso; una nota quita el silencio que hubiera.
 */
export function addNote(score: ScoreData, trackId: string, note: ScoreNote): ScoreData {
  return mapTrack(score, trackId, (t) => {
    const others = t.notes.filter((n) => {
      if (Math.abs(n.beat - note.beat) > EPS) return true
      if (note.rest || n.rest) return false
      return !sameVoice(n, note)
    })
    return { ...t, notes: sortNotes([...others, normalize(note)]) }
  })
}

export function updateNote(score: ScoreData, trackId: string, noteId: string, patch: Partial<Omit<ScoreNote, 'id'>>): ScoreData {
  return mapTrack(score, trackId, (t) => ({
    ...t,
    notes: sortNotes(t.notes.map((n) => (n.id === noteId ? normalize({ ...n, ...patch }) : n)))
  }))
}

export function removeNote(score: ScoreData, trackId: string, noteId: string): ScoreData {
  return mapTrack(score, trackId, (t) => ({ ...t, notes: t.notes.filter((n) => n.id !== noteId) }))
}

/** Sube o baja todas las notas de una pista (no afecta a la percusión). */
export function transposeTrack(score: ScoreData, trackId: string, semitones: number): ScoreData {
  return mapTrack(score, trackId, (t) => {
    if (isPercussionNotation(t.notation) || scoreInstrument(t.instrument).pieces) return t
    return { ...t, notes: t.notes.map((n) => (n.pitch === undefined ? n : { ...n, pitch: clampMidi(n.pitch + semitones), string: undefined })) }
  })
}

/** Notas que suenan (no silencios) y empiezan en el rango de pulsos [from, to). */
export function notesStartingBetween(track: ScoreTrack, fromBeat: number, toBeat: number): ScoreNote[] {
  return track.notes.filter((n) => !n.rest && n.beat >= fromBeat - EPS && n.beat < toBeat - EPS)
}

export const noteEnd = (n: ScoreNote): number => n.beat + noteBeats(n)

function normalize(n: ScoreNote): ScoreNote {
  const out: ScoreNote = { ...n, beat: Math.max(0, Math.round(n.beat * 10000) / 10000) }
  if (out.rest) {
    delete out.pitch
    delete out.piece
    delete out.string
  }
  if (out.pitch !== undefined) out.pitch = clampMidi(out.pitch)
  if (!out.dots) delete out.dots
  if (!out.triplet) delete out.triplet
  return out
}
