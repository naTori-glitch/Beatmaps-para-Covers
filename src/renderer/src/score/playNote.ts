import { scoreInstrument } from '@shared/score/instruments'
import type { ScoreNote, ScoreTrack } from '@shared/score/types'
import type { NoteSynth } from '../audio/NoteSynth'

/** Hace sonar una nota de una pista con el timbre de su instrumento. `at` en el reloj de audio. */
export function playScoreNote(synth: NoteSynth, track: ScoreTrack, note: ScoreNote, at: number, durSec: number): void {
  if (note.rest || track.muted) return
  const def = scoreInstrument(track.instrument)
  const velocity = note.velocity ?? 0.8
  if (def.pieces) {
    const piece = def.pieces.find((p) => p.key === note.piece)
    if (piece) synth.drum(at, piece.sound, piece.tune, velocity, track.volume)
    return
  }
  if (note.pitch === undefined) return
  if (track.notation === 'slash') {
    // Notación rítmica: suena como un rasgueo (acorde mayor rápido).
    ;[0, 4, 7, 12].forEach((iv, i) => synth.note(at + i * 0.012, def.synth, note.pitch! + iv, durSec, velocity * 0.7, track.volume))
    return
  }
  synth.note(at, def.synth, note.pitch, durSec, velocity, track.volume)
}
