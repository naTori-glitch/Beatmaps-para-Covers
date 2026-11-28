import { useEffect, useState, useSyncExternalStore } from 'react'
import type { PlaybackController } from '../audio/PlaybackController'
import { useEditor } from '../editor/editorStore'

const noop = () => () => {}

/** Estado de reproducción (se actualiza cuando arranca, pausa o el bot anuncia algo). */
export function usePlaybackState(pb: PlaybackController | null) {
  const key = useSyncExternalStore(
    pb ? (fn) => pb.subscribe(fn) : noop,
    () => (pb ? `${pb.isPlaying}|${pb.isMarkingStart}|${pb.announcement?.markerId ?? ''}|${pb.announcement?.count ?? ''}` : 'false|false||')
  )
  const [playing, marking, announced] = key.split('|')
  return { playing: playing === 'true', marking: marking === 'true', announcement: announced ? pb?.announcement ?? null : null }
}

/** Tiempo actual de la canción, refrescado ~30 veces por segundo mientras suena. */
export function useLiveTime(): { ms: number; countdown: number | null } {
  const playheadMs = useEditor((s) => s.playheadMs)
  const pb = useEditor((s) => s.playback)
  const [live, setLive] = useState({ ms: playheadMs, countdown: null as number | null })
  useEffect(() => {
    let raf = 0
    let last = 0
    const loop = (t: number) => {
      if (t - last > 33) {
        last = t
        if (pb?.isPlaying) setLive({ ms: pb.currentMs(), countdown: pb.countdownLeft() })
        else setLive((prev) => (prev.ms === useEditor.getState().playheadMs && prev.countdown === null ? prev : { ms: useEditor.getState().playheadMs, countdown: null }))
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [pb])
  return live
}
