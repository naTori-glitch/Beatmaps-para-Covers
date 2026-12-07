import { newId } from '@shared/domain/ids'
import { cmd } from '@shared/editor/commands'
import { scoreInstrument, type ScoreInstrument } from '@shared/score/instruments'
import { clampMidi, fretOf, isPercussionNotation, LETTER_NAMES, MAX_FRET, noteBeats, spelledToMidi, valueInfo } from '@shared/score/music'
import { addNote, addTrack, removeNote, removeTrack, transposeTrack, updateNote, updateTrack } from '@shared/score/Score'
import type { NoteValue, ScoreNote, ScoreTrack } from '@shared/score/types'
import { currentTime, seekTo } from '../editor/actions'
import { useEditor } from '../editor/editorStore'
import { playScoreNote } from './playNote'
import { useScoreUi } from './scoreStore'

/** Acciones de la partitura, compartidas por clics, botones y atajos de teclado. */

const ed = () => useEditor.getState()
const ui = () => useScoreUi.getState()

export function activeTrack(): ScoreTrack | null {
  const tracks = ed().beatmap?.score.tracks ?? []
  return tracks.find((t) => t.id === ui().activeTrackId) ?? tracks[0] ?? null
}

export function selectedNote(): { track: ScoreTrack; note: ScoreNote } | null {
  const track = activeTrack()
  const id = ui().selectedNoteId
  const note = track?.notes.find((n) => n.id === id)
  return track && note ? { track, note } : null
}

/** Desplazamiento entre la nota real y la escrita (clave octavada + instrumento transpositor). */
export function writtenShift(track: ScoreTrack, def: ScoreInstrument = scoreInstrument(track.instrument)): number {
  return (def.writtenOctave ?? 0) + (track.transposing ? def.transpose ?? 0 : 0)
}

/** Paso de la rejilla de la herramienta actual (en pulsos), para ajustar los clics. */
export function toolStep(): number {
  const s = ui()
  return Math.min(1, valueInfo(s.value).beats * (s.triplet ? 2 / 3 : 1))
}

export const snapBeat = (beat: number, step = toolStep()): number => Math.max(0, Math.round(beat / step) * step)

/** Posición del cursor de escritura: el cabezal, ajustado a la figura actual. */
export function cursorBeat(): number {
  const b = ed().beatmap
  if (!b) return 0
  return snapBeat(b.beatGrid().beatAtTime(currentTime()))
}

function toolNote(beat: number): Omit<ScoreNote, 'id'> {
  const s = ui()
  return { beat, value: s.value, dots: s.dots, triplet: s.triplet, rest: s.rest }
}

function preview(track: ScoreTrack, note: ScoreNote): void {
  const pb = ed().playback
  if (!pb || pb.isPlaying || note.rest) return
  const ctx = pb.engine.ctx
  if (ctx.state === 'suspended') void ctx.resume()
  const b = ed().beatmap!
  const grid = b.beatGrid()
  const dur = (grid.timeAtBeat(note.beat + noteBeats(note)) - grid.timeAtBeat(note.beat)) / 1000
  playScoreNote(pb.synth, { ...track, muted: false }, note, ctx.currentTime + 0.01, Math.min(dur, 1.5))
}

/** Inserta una nota (o silencio) en la pista activa y la selecciona. */
export function insertNote(partial: Partial<ScoreNote> & { beat: number }, label = 'Agregar nota'): ScoreNote | null {
  const track = activeTrack()
  if (!track) {
    ed().notify('Primero agrega un instrumento en el panel de abajo')
    return null
  }
  const note: ScoreNote = { ...toolNote(partial.beat), ...partial, id: newId('nt') }
  if (note.rest) {
    delete note.pitch
    delete note.piece
  }
  ed().run(cmd.score(note.rest ? 'Agregar silencio' : label, (s) => addNote(s, track.id, note)))
  ui().selectNote(note.id)
  preview(track, note)
  return note
}

/** Avanza el cabezal hasta el final de la nota recién escrita (como un procesador de texto). */
function advanceCursor(note: ScoreNote): void {
  const b = ed().beatmap
  if (!b || ed().playback?.isPlaying) return
  seekTo(b.beatGrid().timeAtBeat(note.beat + noteBeats(note)))
}

/** Altura de referencia para elegir la octava al escribir con letras: la última nota o el centro del rango. */
function referencePitch(track: ScoreTrack): number {
  const sel = selectedNote()
  if (sel?.note.pitch !== undefined) return sel.note.pitch
  const last = [...track.notes].reverse().find((n) => n.pitch !== undefined)
  if (last?.pitch !== undefined) return last.pitch
  const r = scoreInstrument(track.instrument).range ?? [48, 72]
  return Math.round((r[0] + r[1]) / 2)
}

/** Tecla A–G: escribe esa nota en el cursor, en la octava más cercana a la anterior. */
export function insertLetter(letterKey: string): void {
  const track = activeTrack()
  if (!track) {
    ed().notify('Primero agrega un instrumento en el panel de abajo')
    return
  }
  const def = scoreInstrument(track.instrument)
  if (def.pieces) {
    insertPieceAtCursor()
    return
  }
  const letter = ['c', 'd', 'e', 'f', 'g', 'a', 'b'].indexOf(letterKey)
  if (letter < 0) return
  const ref = referencePitch(track)
  const acc = ui().accidental
  let best = 0
  let bestDist = Infinity
  for (let octave = 0; octave <= 9; octave++) {
    const m = spelledToMidi({ letter, acc, octave })
    if (Math.abs(m - ref) < bestDist) {
      best = m
      bestDist = Math.abs(m - ref)
    }
  }
  const n = insertNote({ beat: cursorBeat(), rest: false, pitch: clampMidi(best), spelling: acc < 0 ? 'flat' : 'sharp' }, `Agregar ${LETTER_NAMES[letter]}`)
  if (n) advanceCursor(n)
}

/** Tecla X: el elemento de percusión elegido (o una nota en la altura de referencia). */
export function insertPieceAtCursor(): void {
  const track = activeTrack()
  if (!track) {
    ed().notify('Primero agrega un instrumento en el panel de abajo')
    return
  }
  const def = scoreInstrument(track.instrument)
  const beat = cursorBeat()
  const n = def.pieces
    ? insertNote({ beat, rest: false, piece: ui().piece && def.pieces.some((p) => p.key === ui().piece) ? ui().piece! : def.pieces[0].key })
    : insertNote({ beat, rest: false, pitch: referencePitch(track) })
  if (n) advanceCursor(n)
}

/** Tecla 0: silencio en el cursor. */
export function insertRestAtCursor(): void {
  const n = insertNote({ beat: cursorBeat(), rest: true })
  if (n) advanceCursor(n)
}

export function deleteSelectedNote(): void {
  const sel = selectedNote()
  if (!sel) return
  ed().run(cmd.score('Borrar nota', (s) => removeNote(s, sel.track.id, sel.note.id)))
  ui().selectNote(null)
}

export function patchSelectedNote(patch: Partial<Omit<ScoreNote, 'id'>>, group?: string): void {
  const sel = selectedNote()
  if (!sel) return
  ed().run(cmd.score('Editar nota', (s) => updateNote(s, sel.track.id, sel.note.id, patch), group))
  const next = { ...sel.note, ...patch }
  if (patch.pitch !== undefined || patch.piece !== undefined) preview(sel.track, next)
}

/** Flechas ↑/↓: altura (semitono u octava), elemento de percusión o traste. */
export function moveSelected(delta: number): void {
  const sel = selectedNote()
  if (!sel || sel.note.rest) return
  const def = scoreInstrument(sel.track.instrument)
  if (def.pieces) {
    const sorted = [...def.pieces].sort((a, b) => a.pos - b.pos)
    const i = sorted.findIndex((p) => p.key === sel.note.piece)
    const next = sorted[Math.max(0, Math.min(sorted.length - 1, i + Math.sign(delta)))]
    patchSelectedNote({ piece: next.key }, 'move-piece')
    return
  }
  if (sel.note.pitch === undefined) return
  const pitch = clampMidi(sel.note.pitch + delta)
  if (sel.track.notation === 'tab' && def.tuning) {
    const pos = fretOf(sel.note, def.tuning)
    if (pos && pitch - def.tuning[pos.string] >= 0 && pitch - def.tuning[pos.string] <= MAX_FRET) {
      patchSelectedNote({ pitch, string: pos.string }, 'move-pitch')
      return
    }
  }
  patchSelectedNote({ pitch, spelling: delta < 0 ? 'flat' : 'sharp' }, 'move-pitch')
}

let fretBuffer = ''
let fretTimer: ReturnType<typeof setTimeout> | null = null
/** En tablatura, los dígitos escriben el traste de la nota elegida (dos dígitos seguidos = 10-24). */
export function typeFret(digit: string): boolean {
  const sel = selectedNote()
  const def = sel && scoreInstrument(sel.track.instrument)
  if (!sel || !def?.tuning || sel.track.notation !== 'tab' || sel.note.rest) return false
  fretBuffer = fretTimer && fretBuffer.length === 1 ? fretBuffer + digit : digit
  if (fretTimer) clearTimeout(fretTimer)
  fretTimer = setTimeout(() => {
    fretBuffer = ''
    fretTimer = null
  }, 700)
  let fret = Number(fretBuffer)
  if (fret > MAX_FRET) fret = Number(digit)
  const string = fretOf(sel.note, def.tuning)?.string ?? 0
  patchSelectedNote({ pitch: def.tuning[string] + fret, string }, 'tab-fret')
  return true
}

/** Elegir figura: cambia la herramienta y, si hay una nota elegida, también esa nota. */
export function chooseValue(value: NoteValue): void {
  ui().setTool({ value })
  if (selectedNote()) patchSelectedNote({ value })
}

export function toggleDots(): void {
  const dots = ((ui().dots + 1) % 3) as 0 | 1 | 2
  ui().setTool({ dots })
  if (selectedNote()) patchSelectedNote({ dots })
}

export function toggleTriplet(): void {
  const triplet = !ui().triplet
  ui().setTool({ triplet })
  if (selectedNote()) patchSelectedNote({ triplet })
}

export function selectNeighbour(dir: 1 | -1): boolean {
  const sel = selectedNote()
  if (!sel) return false
  const notes = sel.track.notes
  const i = notes.findIndex((n) => n.id === sel.note.id)
  const next = notes[i + dir]
  if (!next) return true
  ui().selectNote(next.id)
  const b = ed().beatmap
  if (b) seekTo(b.beatGrid().timeAtBeat(next.beat))
  return true
}

// ---------- Pistas ----------

export function addInstrumentTrack(key: string): void {
  const id = newId('tr')
  ed().run(cmd.score(`Agregar ${scoreInstrument(key).name}`, (s) => addTrack(s, key, id)))
  const def = scoreInstrument(key)
  ui().setActiveTrack(id)
  ui().setTool({ piece: def.pieces?.[0]?.key ?? null, rest: false })
  ed().notify(`${def.name} agregado: haz clic en el pentagrama o usa el teclado para escribir`)
}

export function patchTrack(trackId: string, patch: Parameters<typeof updateTrack>[2], group?: string): void {
  ed().run(cmd.score('Editar pista', (s) => updateTrack(s, trackId, patch), group))
}

export function deleteTrack(trackId: string): void {
  ed().run(cmd.score('Borrar pista', (s) => removeTrack(s, trackId)))
  if (ui().activeTrackId === trackId) ui().setActiveTrack(null)
}

export function transposeActive(semitones: number): void {
  const t = activeTrack()
  if (!t) return
  if (isPercussionNotation(t.notation)) {
    ed().notify('La percusión no se transpone')
    return
  }
  ed().run(cmd.score(`Transponer ${semitones > 0 ? '+' : ''}${semitones}`, (s) => transposeTrack(s, t.id, semitones)))
}

export function clearActiveTrack(): void {
  const t = activeTrack()
  if (!t) return
  ed().run(cmd.score(`Vaciar ${t.name}`, (s) => ({ ...s, tracks: s.tracks.map((x) => (x.id === t.id ? { ...x, notes: [] } : x)) })))
  ui().selectNote(null)
}
