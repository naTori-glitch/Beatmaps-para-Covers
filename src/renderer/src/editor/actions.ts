import { newId } from '@shared/domain/ids'
import type { MarkerType } from '@shared/domain/types'
import { cmd } from '@shared/editor/commands'
import { defaultLabel } from '../lib/format'
import { useEditor } from './editorStore'

/** Acciones del editor compartidas por botones y atajos de teclado. */
const st = () => useEditor.getState()

export function currentTime(): number {
  const s = st()
  return s.playback?.isPlaying ? s.playback.currentMs() : s.playheadMs
}

export function snapTime(ms: number, force = false): number {
  const s = st()
  if (!s.beatmap || (!s.snap && !force)) return Math.round(ms)
  return s.beatmap.beatGrid().snap(ms, s.beatmap.metronome.subdivision)
}

export function addMarkerAt(type: MarkerType, ms = currentTime()): void {
  const s = st()
  const b = s.beatmap
  if (!b) return
  const grid = b.beatGrid()
  const startMs = Math.max(0, snapTime(ms))
  const lengthMs = grid.intervalAt(startMs) * grid.beatsPerBarAt(startMs) * 4
  const instrument = type === 'solo' ? lastSoloInstrument() : undefined
  const id = newId('mk')
  s.run(
    cmd.addMarker({
      id,
      type,
      startMs,
      endMs: Math.min(Math.round(startMs + lengthMs), Math.round(s.durationMs)),
      label: defaultLabel(type, instrument, s.instruments),
      instrument,
      announce: true
    })
  )
  s.select(id)
}

function lastSoloInstrument(): string {
  const solos = st().beatmap?.markers.filter((m) => m.type === 'solo' && m.instrument) ?? []
  return solos[solos.length - 1]?.instrument ?? 'quena'
}

export function deleteSelected(): void {
  const s = st()
  if (!s.selectedId) return
  s.run(cmd.removeMarker(s.selectedId))
  s.select(null)
}

export async function togglePlay(): Promise<void> {
  const s = st()
  const pb = s.playback
  if (!pb) return
  if (pb.isPlaying) {
    const at = pb.currentMs()
    pb.pause()
    s.setPlayhead(Math.max(0, at))
  } else {
    await pb.playFrom(s.playheadMs)
  }
}

export async function playWithCountdown(): Promise<void> {
  await st().playback?.playWithCountdown()
}

export async function startMarking(): Promise<void> {
  const s = st()
  await s.playback?.startMarking()
  s.notify('Prepárate: en 5 s empieza el audio. Pulsa I cuando empiece la música.')
}

/** Fija el inicio de la canción en el instante actual (tecla I). */
export function markSongStart(): void {
  const s = st()
  const pb = s.playback
  if (!pb || !s.beatmap) return
  const ms = pb.isMarkingStart ? pb.confirmStart() : Math.round(currentTime())
  s.run(cmd.setSongStart(ms))
  s.notify(`Inicio marcado en ${(ms / 1000).toFixed(3)} s`)
}

export function seekTo(ms: number): void {
  const s = st()
  const clamped = Math.max(0, Math.min(ms, s.durationMs))
  s.setPlayhead(clamped)
  if (s.playback?.isPlaying) s.playback.seek(clamped)
}

export function stepBeats(n: number): void {
  const s = st()
  if (!s.beatmap) return
  const grid = s.beatmap.beatGrid()
  const now = currentTime()
  const beat = grid.beatAt(now)
  const interval = grid.intervalAt(now)
  let target: number
  if (beat.timeMs > now) target = n > 0 ? beat.timeMs : now + interval * n // antes del inicio
  else if (n > 0) target = beat.timeMs + interval * n
  else target = now - beat.timeMs > 2 ? beat.timeMs : beat.timeMs + interval * n
  seekTo(target)
}

const taps: number[] = []
/** Tempo por toques (tecla B): después de 4 toques ajusta el BPM. */
export function tapTempo(): void {
  const now = performance.now()
  if (taps.length && now - taps[taps.length - 1] > 2000) taps.length = 0
  taps.push(now)
  if (taps.length > 8) taps.shift()
  if (taps.length < 4) {
    st().notify(`Tempo por toques: ${taps.length}/4`)
    return
  }
  const avg = (taps[taps.length - 1] - taps[0]) / (taps.length - 1)
  const bpm = Math.round((60000 / avg) * 10) / 10
  st().run(cmd.setBpm(bpm, 'tap-tempo'))
  st().notify(`BPM por toques: ${bpm}`)
}

export function zoomBy(factor: number): void {
  const s = st()
  const center = currentTime()
  const newZoom = Math.min(1200, Math.max(8, s.zoom * factor))
  // Mantiene el cabezal en la misma posición de pantalla.
  const px = ((center - s.scrollMs) / 1000) * s.zoom
  s.setView({ zoom: newZoom, scrollMs: center - (px / newZoom) * 1000 })
}
