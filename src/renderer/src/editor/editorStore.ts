import { create } from 'zustand'
import type { WaveformPeaks } from '@shared/analysis/waveform'
import { Beatmap } from '@shared/domain/Beatmap'
import type { ValidationError } from '@shared/domain/BeatmapValidator'
import type { Instrument, SongData, VersionSummary } from '@shared/domain/types'
import { CommandHistory, type Command } from '@shared/editor/commands'
import type { PlaybackController } from '../audio/PlaybackController'

export type SaveState = 'saved' | 'saving' | 'unsaved' | 'invalid'

const AUTOSAVE_DELAY_MS = 1200
const history = new CommandHistory(100)
let autosaveTimer: ReturnType<typeof setTimeout> | null = null
let revision = 0

interface EditorState {
  song: SongData | null
  beatmap: Beatmap | null
  instruments: Instrument[]
  peaks: WaveformPeaks | null
  durationMs: number
  playback: PlaybackController | null

  selectedId: string | null
  playheadMs: number
  /** Píxeles por segundo en la línea de tiempo. */
  zoom: number
  /** Tiempo en el borde izquierdo de la línea de tiempo. */
  scrollMs: number
  snap: boolean
  follow: boolean
  rate: number
  botEnabled: boolean

  saveState: SaveState
  errors: ValidationError[]
  versions: VersionSummary[]
  toast: { text: string; id: number } | null
  canUndo: boolean
  canRedo: boolean

  open(p: { song: SongData; beatmap: Beatmap; instruments: Instrument[]; peaks: WaveformPeaks; durationMs: number; playback: PlaybackController }): void
  close(): Promise<void>
  run(c: Command): void
  undo(): void
  redo(): void
  select(id: string | null): void
  setPlayhead(ms: number): void
  setView(v: { zoom?: number; scrollMs?: number }): void
  setSnap(v: boolean): void
  setFollow(v: boolean): void
  setRate(v: number): void
  setBot(v: boolean): void
  notify(text: string): void
  saveNow(): Promise<void>
  saveVersion(note: string): Promise<void>
  restoreVersion(versionId: string): Promise<void>
}

export const useEditor = create<EditorState>((set, get) => {
  const afterChange = (beatmap: Beatmap) => {
    revision++
    set({ beatmap, saveState: 'unsaved', canUndo: history.canUndo, canRedo: history.canRedo })
    if (autosaveTimer) clearTimeout(autosaveTimer)
    autosaveTimer = setTimeout(() => void get().saveNow(), AUTOSAVE_DELAY_MS)
  }

  return {
    song: null,
    beatmap: null,
    instruments: [],
    peaks: null,
    durationMs: 0,
    playback: null,
    selectedId: null,
    playheadMs: 0,
    zoom: 120,
    scrollMs: 0,
    snap: true,
    follow: true,
    rate: 1,
    botEnabled: true,
    saveState: 'saved',
    errors: [],
    versions: [],
    toast: null,
    canUndo: false,
    canRedo: false,

    open: ({ song, beatmap, instruments, peaks, durationMs, playback }) => {
      history.clear()
      revision = 0
      playback.announcer.enabled = get().botEnabled
      set({
        song,
        beatmap,
        instruments,
        peaks,
        durationMs,
        playback,
        selectedId: null,
        playheadMs: 0,
        scrollMs: Math.max(0, beatmap.timing.songStartMs - beatmap.timing.leadInMs - 1000),
        saveState: 'saved',
        errors: [],
        canUndo: false,
        canRedo: false,
        rate: 1
      })
      void window.api.listVersions(beatmap.id).then((versions) => set({ versions }))
    },

    close: async () => {
      if (autosaveTimer) clearTimeout(autosaveTimer)
      if (get().saveState === 'unsaved') await get().saveNow()
      await get().playback?.dispose()
      history.clear()
      set({ song: null, beatmap: null, peaks: null, playback: null, versions: [] })
    },

    run: (c) => {
      const b = get().beatmap
      if (b) afterChange(history.run(c, b))
    },
    undo: () => {
      const b = get().beatmap
      const prev = b && history.undo(b)
      if (prev) afterChange(prev)
    },
    redo: () => {
      const b = get().beatmap
      const next = b && history.redo(b)
      if (next) afterChange(next)
    },

    select: (selectedId) => set({ selectedId }),
    setPlayhead: (ms) => set({ playheadMs: Math.max(0, Math.min(ms, get().durationMs)) }),
    setView: ({ zoom, scrollMs }) =>
      set((s) => ({
        zoom: zoom === undefined ? s.zoom : Math.min(1200, Math.max(8, zoom)),
        scrollMs: scrollMs === undefined ? s.scrollMs : Math.max(-6000, Math.min(scrollMs, s.durationMs))
      })),
    setSnap: (snap) => set({ snap }),
    setFollow: (follow) => set({ follow }),
    setRate: (rate) => {
      get().playback?.setRate(rate)
      set({ rate })
    },
    setBot: (botEnabled) => {
      const pb = get().playback
      if (pb) pb.announcer.enabled = botEnabled
      set({ botEnabled })
    },
    notify: (text) => set({ toast: { text, id: Date.now() } }),

    saveNow: async () => {
      const b = get().beatmap
      if (!b) return
      if (autosaveTimer) clearTimeout(autosaveTimer)
      const rev = revision
      set({ saveState: 'saving' })
      try {
        const res = await window.api.saveBeatmap(b.toData())
        if (rev !== revision) {
          set({ saveState: 'unsaved' })
          autosaveTimer = setTimeout(() => void get().saveNow(), AUTOSAVE_DELAY_MS)
          return
        }
        if (res.ok) set({ saveState: 'saved', errors: [] })
        else set({ saveState: 'invalid', errors: res.errors })
      } catch (err) {
        set({ saveState: 'unsaved' })
        get().notify(`No se pudo guardar: ${err instanceof Error ? err.message : String(err)}`)
      }
    },

    saveVersion: async (note) => {
      const b = get().beatmap
      if (!b) return
      await get().saveNow()
      if (get().saveState === 'invalid') {
        get().notify('Corrige los errores antes de guardar una versión')
        return
      }
      const v = await window.api.saveVersion(b.id, note || 'Guardado manual')
      set({ versions: await window.api.listVersions(b.id) })
      get().notify(`Versión ${v.versionNumber} guardada`)
    },

    restoreVersion: async (versionId) => {
      const data = await window.api.restoreVersion(versionId)
      history.clear()
      revision++
      set({
        beatmap: Beatmap.fromData(data),
        saveState: 'saved',
        errors: [],
        selectedId: null,
        canUndo: false,
        canRedo: false,
        versions: await window.api.listVersions(data.id)
      })
      get().notify('Versión restaurada (el estado anterior quedó guardado como versión)')
    }
  }
})
