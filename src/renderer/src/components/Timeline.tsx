import { useEffect, useRef } from 'react'
import { newId } from '@shared/domain/ids'
import { cmd } from '@shared/editor/commands'
import { addMarkerAt, seekTo, snapTime } from '../editor/actions'
import { useEditor } from '../editor/editorStore'
import { TIMELINE_HEIGHT, TimelineRenderer, type DrawState } from '../timeline/TimelineRenderer'

type Drag =
  | { mode: 'seek' }
  | { mode: 'move' | 'start' | 'end'; id: string; group: string; grabMs: number; origStart: number; origEnd: number }

const MIN_LEN = 50

function drawState(): DrawState | null {
  const s = useEditor.getState()
  if (!s.beatmap) return null
  const pb = s.playback
  return {
    beatmap: s.beatmap,
    peaks: s.peaks,
    durationMs: s.durationMs,
    zoom: s.zoom,
    scrollMs: s.scrollMs,
    playheadMs: pb?.isPlaying ? pb.currentMs() : s.playheadMs,
    selectedId: s.selectedId,
    instruments: s.instruments
  }
}

/** Línea de tiempo: forma de onda, rejilla, carriles de secciones y solos, metrónomo. */
export function Timeline() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const widthRef = useRef(800)
  const dragRef = useRef<Drag | null>(null)

  // Tamaño y bucle de dibujo
  useEffect(() => {
    const wrap = wrapRef.current!
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    const renderer = new TimelineRenderer(ctx)
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      widthRef.current = wrap.clientWidth
      canvas.width = Math.floor(wrap.clientWidth * dpr)
      canvas.height = Math.floor(TIMELINE_HEIGHT * dpr)
      canvas.style.width = `${wrap.clientWidth}px`
      canvas.style.height = `${TIMELINE_HEIGHT}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(wrap)
    resize()

    let raf = 0
    const loop = () => {
      const s = drawState()
      if (s) {
        const st = useEditor.getState()
        // Seguir el cabezal durante la reproducción
        if (st.playback?.isPlaying && st.follow && !dragRef.current) {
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

    // Rueda: desplazar; Ctrl + rueda: zoom alrededor del cursor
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
        const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / st.zoom * 1000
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
    const s = drawState()
    if (!s || e.button !== 0) return
    const { x, y } = local(e)
    const hit = TimelineRenderer.hitTest(x, y, s)
    canvasRef.current!.setPointerCapture(e.pointerId)
    const st = useEditor.getState()
    if (hit.kind === 'marker') {
      const m = s.beatmap.marker(hit.id)!
      st.select(hit.id)
      dragRef.current = {
        mode: hit.edge ?? 'move',
        id: hit.id,
        group: newId('drag'),
        grabMs: TimelineRenderer.xToMs(x, s) - m.startMs,
        origStart: m.startMs,
        origEnd: m.endMs
      }
    } else {
      if (hit.kind === 'lane') st.select(null)
      dragRef.current = { mode: 'seek' }
      seekTo(TimelineRenderer.xToMs(x, s))
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const s = drawState()
    const canvas = canvasRef.current!
    if (!s) return
    const { x, y } = local(e)
    const drag = dragRef.current
    if (!drag) {
      const hit = TimelineRenderer.hitTest(x, y, s)
      canvas.style.cursor = hit.kind === 'marker' ? (hit.edge ? 'ew-resize' : 'grab') : hit.kind === 'lane' ? 'copy' : 'pointer'
      return
    }
    const ms = TimelineRenderer.xToMs(x, s)
    const st = useEditor.getState()
    if (drag.mode === 'seek') {
      seekTo(ms)
      return
    }
    // Alt desactiva el ajuste a la rejilla mientras se arrastra.
    const snap = (t: number) => (e.altKey ? Math.round(t) : snapTime(t))
    const len = drag.origEnd - drag.origStart
    if (drag.mode === 'move') {
      const start = Math.max(0, Math.min(snap(ms - drag.grabMs), st.durationMs - len))
      st.run(cmd.updateMarker(drag.id, { startMs: start, endMs: start + len }, drag.group))
    } else if (drag.mode === 'start') {
      st.run(cmd.updateMarker(drag.id, { startMs: Math.max(0, Math.min(snap(ms), drag.origEnd - MIN_LEN)) }, drag.group))
    } else {
      st.run(cmd.updateMarker(drag.id, { endMs: Math.min(st.durationMs, Math.max(snap(ms), drag.origStart + MIN_LEN)) }, drag.group))
    }
    canvas.style.cursor = drag.mode === 'move' ? 'grabbing' : 'ew-resize'
  }

  const onPointerUp = (e: React.PointerEvent) => {
    dragRef.current = null
    canvasRef.current!.releasePointerCapture(e.pointerId)
  }

  // Doble clic en un carril vacío: crea un coro (carril de secciones) o un solo.
  const onDoubleClick = (e: React.MouseEvent) => {
    const s = drawState()
    if (!s) return
    const { x, y } = local(e)
    const hit = TimelineRenderer.hitTest(x, y, s)
    if (hit.kind === 'lane') addMarkerAt(hit.lane === 'solos' ? 'solo' : 'coro', hit.ms)
  }

  return (
    <div className="timeline" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        data-testid="timeline"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onDoubleClick={onDoubleClick}
      />
    </div>
  )
}
