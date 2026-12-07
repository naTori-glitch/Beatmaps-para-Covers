import { useEffect, useRef } from 'react'
import { newId } from '@shared/domain/ids'
import { scoreInstrument, type ScoreInstrument } from '@shared/score/instruments'
import { clampMidi, fretOf, MAX_FRET, midiAtPosition } from '@shared/score/music'
import type { ScoreNote, ScoreTrack } from '@shared/score/types'
import { seekTo } from '../editor/actions'
import { useEditor } from '../editor/editorStore'
import { activeTrack, deleteSelectedNote, insertNote, patchSelectedNote, snapBeat, writtenShift } from '../score/scoreActions'
import { ScoreRenderer, SCORE_HEIGHT, type ScoreDrawState, type StaffHit } from '../score/ScoreRenderer'
import { useScoreUi } from '../score/scoreStore'
import { TimelineRenderer } from '../timeline/TimelineRenderer'

type Drag =
  | { mode: 'seek' }
  | { mode: 'note'; noteId: string; group: string; grabBeats: number; startBeat: number; moved: boolean; lastKey: string }

function drawState(hover: StaffHit | null): ScoreDrawState | null {
  const s = useEditor.getState()
  if (!s.beatmap) return null
  const ui = useScoreUi.getState()
  const track = activeTrack()
  const def = track ? scoreInstrument(track.instrument) : null
  const pb = s.playback
  const pieceHead = def?.pieces?.find((p) => p.key === ui.piece)?.head
  return {
    beatmap: s.beatmap,
    track,
    def,
    shift: track && def ? writtenShift(track, def) : 0,
    zoom: s.zoom,
    scrollMs: s.scrollMs,
    playheadMs: pb?.isPlaying ? pb.currentMs() : s.playheadMs,
    playing: !!pb?.isPlaying,
    durationMs: s.durationMs,
    selectedNoteId: ui.selectedNoteId,
    hover,
    ghost: { value: ui.value, rest: ui.rest, head: pieceHead && pieceHead !== 'normal' ? 'x' : 'normal' }
  }
}

/** Convierte un clic en el pentagrama en la nota que corresponde según el tipo de notación. */
function noteFromHit(hit: StaffHit, track: ScoreTrack, def: ScoreInstrument): Partial<ScoreNote> {
  const ui = useScoreUi.getState()
  if (ui.rest) return { rest: true }
  if (def.pieces) {
    const at = def.pieces.filter((p) => p.pos === hit.pos)
    const piece = at.find((p) => p.key === ui.piece) ?? at[0] ?? [...def.pieces].sort((a, b) => Math.abs(a.pos - hit.pos) - Math.abs(b.pos - hit.pos))[0]
    return { piece: piece.key, rest: false }
  }
  if (track.notation === 'tab' && def.tuning) {
    return { pitch: def.tuning[hit.string] + Math.min(MAX_FRET, ui.fret), string: hit.string, rest: false }
  }
  if (track.notation === 'slash') {
    const r = def.range ?? [48, 72]
    return { pitch: Math.round((r[0] + r[1]) / 2), rest: false }
  }
  const written = midiAtPosition(hit.pos, hit.clef, ui.accidental)
  return { pitch: clampMidi(written - writtenShift(track, def)), spelling: ui.accidental < 0 ? 'flat' : 'sharp', rest: false }
}

/** Pestañas de pistas encima de la partitura. */
function TrackTabs() {
  const tracks = useEditor((s) => s.beatmap?.score.tracks ?? [])
  const activeId = useScoreUi((s) => s.activeTrackId)
  const setActive = useScoreUi((s) => s.setActiveTrack)
  const current = tracks.find((t) => t.id === activeId) ?? tracks[0]
  return (
    <div className="track-tabs" data-testid="track-tabs">
      {tracks.length === 0 && <span className="muted">Sin instrumentos todavía</span>}
      {tracks.map((t) => {
        const def = scoreInstrument(t.instrument)
        return (
          <button key={t.id} className={t.id === current?.id ? 'active' : ''} onClick={() => setActive(t.id)} title={def.name}>
            <span className="swatch" style={{ background: def.color }} />
            {t.name}
            {t.muted && <span className="muted"> (silenciada)</span>}
            <span className="count">{t.notes.length}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Partitura editable sincronizada con la canción (reemplaza a la línea de tiempo con el interruptor). */
export function ScoreView() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const widthRef = useRef(800)
  const dragRef = useRef<Drag | null>(null)
  const hoverRef = useRef<StaffHit | null>(null)

  useEffect(() => {
    const wrap = wrapRef.current!
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    const renderer = new ScoreRenderer(ctx)
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      widthRef.current = wrap.clientWidth
      canvas.width = Math.floor(wrap.clientWidth * dpr)
      canvas.height = Math.floor(SCORE_HEIGHT * dpr)
      canvas.style.width = `${wrap.clientWidth}px`
      canvas.style.height = `${SCORE_HEIGHT}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(wrap)
    resize()

    let raf = 0
    const loop = () => {
      const s = drawState(hoverRef.current)
      if (s) {
        const st = useEditor.getState()
        if (s.playing && st.follow && !dragRef.current) {
          const viewMs = (widthRef.current / st.zoom) * 1000
          if (s.playheadMs > st.scrollMs + viewMs * 0.85 || s.playheadMs < st.scrollMs) {
            st.setView({ scrollMs: s.playheadMs - viewMs * 0.15 })
            s.scrollMs = useEditor.getState().scrollMs
          }
        }
        renderer.draw(s, widthRef.current)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const st = useEditor.getState()
      const rect = canvas.getBoundingClientRect()
      const px = e.clientX - rect.left
      if (e.ctrlKey) {
        const at = TimelineRenderer.xToMs(px, st)
        const zoom = Math.min(1200, Math.max(8, st.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))
        st.setView({ zoom, scrollMs: at - (px / zoom) * 1000 })
      } else {
        const delta = ((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / st.zoom) * 1000
        st.setView({ scrollMs: st.scrollMs + delta })
      }
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('wheel', onWheel)
    }
  }, [])

  const local = (e: React.PointerEvent | React.MouseEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    const s = drawState(null)
    if (!s || e.button !== 0) return
    const { x, y } = local(e)
    const hit = ScoreRenderer.hitTest(x, y, s)
    canvasRef.current!.setPointerCapture(e.pointerId)
    const grid = s.beatmap.beatGrid()
    const ui = useScoreUi.getState()
    if (hit.kind === 'ruler') {
      dragRef.current = { mode: 'seek' }
      seekTo(hit.ms)
      return
    }
    if (hit.kind === 'note') {
      ui.selectNote(hit.note.id)
      dragRef.current = {
        mode: 'note',
        noteId: hit.note.id,
        group: newId('sdrag'),
        grabBeats: grid.beatAtTime(TimelineRenderer.xToMs(x, s)) - hit.note.beat,
        startBeat: hit.note.beat,
        moved: false,
        lastKey: ''
      }
      return
    }
    const track = activeTrack()
    if (!track) {
      useEditor.getState().notify('Primero agrega un instrumento en el panel de abajo')
      return
    }
    const beat = e.altKey ? Math.max(0, grid.beatAtTime(hit.ms)) : snapBeat(grid.beatAtTime(hit.ms))
    insertNote({ beat, ...noteFromHit(hit, track, scoreInstrument(track.instrument)) })
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const s = drawState(null)
    if (!s) return
    const { x, y } = local(e)
    const drag = dragRef.current
    const canvas = canvasRef.current!
    if (!drag) {
      const hit = ScoreRenderer.hitTest(x, y, s)
      hoverRef.current = hit.kind === 'staff' ? hit : null
      canvas.style.cursor = hit.kind === 'note' ? 'grab' : hit.kind === 'staff' ? 'crosshair' : 'pointer'
      return
    }
    hoverRef.current = null
    if (drag.mode === 'seek') {
      seekTo(TimelineRenderer.xToMs(x, s))
      return
    }
    // Arrastrar una nota: en el tiempo (horizontal) y en altura / elemento / cuerda (vertical).
    const track = activeTrack()
    const note = track?.notes.find((n) => n.id === drag.noteId)
    if (!track || !note) return
    const def = scoreInstrument(track.instrument)
    const grid = s.beatmap.beatGrid()
    const rawBeat = grid.beatAtTime(TimelineRenderer.xToMs(x, s)) - drag.grabBeats
    const beat = e.altKey ? Math.max(0, rawBeat) : snapBeat(rawBeat)
    const patch: Partial<ScoreNote> = {}
    if (Math.abs(beat - note.beat) > 1e-6) patch.beat = beat
    if (!note.rest) {
      const hit = ScoreRenderer.hitTest(x, y, { ...s, track: { ...track, notes: [] } })
      if (hit.kind === 'staff') {
        if (def.pieces) {
          const p = noteFromHit(hit, track, def).piece
          if (p && p !== note.piece) patch.piece = p
        } else if (track.notation === 'tab' && def.tuning) {
          const cur = fretOf(note, def.tuning)
          if (cur && hit.string !== cur.string) {
            const pitch = def.tuning[hit.string] + cur.fret
            patch.pitch = pitch
            patch.string = hit.string
          }
        } else if (track.notation !== 'slash') {
          const next = noteFromHit({ ...hit }, track, def)
          if (next.pitch !== undefined && next.pitch !== note.pitch) {
            patch.pitch = next.pitch
            patch.spelling = next.spelling
          }
        }
      }
    }
    const key = JSON.stringify(patch)
    if (Object.keys(patch).length > 0 && key !== drag.lastKey) {
      drag.lastKey = key
      drag.moved = true
      patchSelectedNote(patch, drag.group)
    }
    canvas.style.cursor = 'grabbing'
  }

  const onPointerUp = (e: React.PointerEvent) => {
    dragRef.current = null
    canvasRef.current!.releasePointerCapture(e.pointerId)
  }

  // Clic derecho sobre una nota: borrarla.
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    const s = drawState(null)
    if (!s) return
    const { x, y } = local(e)
    const hit = ScoreRenderer.hitTest(x, y, s)
    if (hit.kind === 'note') {
      useScoreUi.getState().selectNote(hit.note.id)
      deleteSelectedNote()
    }
  }

  return (
    <div className="score-area">
      <TrackTabs />
      <div className="timeline score-canvas" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          data-testid="score-canvas"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => (hoverRef.current = null)}
          onContextMenu={onContextMenu}
        />
      </div>
    </div>
  )
}
