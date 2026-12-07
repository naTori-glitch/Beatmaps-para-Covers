import { useEffect, useState } from 'react'
import { BpmDetector } from '@shared/analysis/BpmDetector'
import { computePeaks } from '@shared/analysis/waveform'
import { Beatmap } from '@shared/domain/Beatmap'
import { PlaybackController } from '../audio/PlaybackController'
import * as A from '../editor/actions'
import { useEditor, type SaveState } from '../editor/editorStore'
import { monoSamples, toArrayBuffer } from '../lib/analyzeSong'
import { announcementText, formatMs } from '../lib/format'
import { NOTE_VALUES } from '@shared/score/music'
import * as S from '../score/scoreActions'
import { useScoreUi } from '../score/scoreStore'
import { ChromaticPulse } from './ChromaticPulse'
import { useLiveTime, usePlaybackState } from './hooks'
import { PropertiesPanel } from './PropertiesPanel'
import { ScorePalette } from './ScorePalette'
import { ScoreView } from './ScoreView'
import { ErrorsPanel, MarkerList, VersionsPanel } from './SidePanels'
import { Timeline } from './Timeline'

/** Interruptor Línea de tiempo / Partitura (tecla V). */
function ModeSwitch() {
  const mode = useScoreUi((s) => s.mode)
  const setMode = useScoreUi((s) => s.setMode)
  return (
    <div className="mode-switch" role="group" aria-label="Vista del editor" title="Cambiar vista (tecla V)">
      <button data-testid="mode-timeline" className={mode === 'timeline' ? 'on' : ''} onClick={() => setMode('timeline')}>Línea de tiempo</button>
      <button data-testid="mode-score" className={mode === 'score' ? 'on' : ''} onClick={() => setMode('score')}>𝄞 Partitura</button>
    </div>
  )
}

/** Atajos del modo partitura. Devuelve true si la tecla se usó. */
function scoreKey(e: KeyboardEvent): boolean {
  const k = e.key.toLowerCase()
  const ui = useScoreUi.getState()
  if (k === 'arrowup' || k === 'arrowdown') {
    if (!S.selectedNote()) return false
    S.moveSelected((k === 'arrowup' ? 1 : -1) * (e.ctrlKey ? 12 : 1))
    return true
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return false
  if ('abcdefg'.includes(k) && k.length === 1) {
    S.insertLetter(k)
    return true
  }
  if (/^[0-9]$/.test(k)) {
    if (S.typeFret(k)) return true
    if (k === '0') S.insertRestAtCursor()
    const v = NOTE_VALUES.find((n) => n.key === k)
    if (v) S.chooseValue(v.value)
    return true
  }
  switch (k) {
    case 'x':
      S.insertPieceAtCursor()
      return true
    case '.':
      S.toggleDots()
      return true
    case 't':
      S.toggleTriplet()
      return true
    case 'r':
      ui.setTool({ rest: !ui.rest })
      return true
    case 'arrowleft':
    case 'arrowright':
      return S.selectNeighbour(k === 'arrowright' ? 1 : -1)
    case 'delete':
    case 'backspace':
      S.deleteSelectedNote()
      return true
    case 'escape':
      ui.selectNote(null)
      return true
  }
  return false
}

/** En modo partitura solo siguen activas las teclas de reproducción y zoom de la línea de tiempo. */
const SHARED_KEYS = new Set([' ', 'enter', 'home', '+', '=', '-', 'arrowleft', 'arrowright'])

const SAVE_LABEL: Record<SaveState, string> = {
  saved: 'Guardado',
  saving: 'Guardando…',
  unsaved: 'Cambios sin guardar',
  invalid: 'No guardado: revisa los errores'
}

/** Reloj grande + conteo 1-2-3 del bot. */
function LiveDisplay() {
  const beatmap = useEditor((s) => s.beatmap)
  const { ms } = useLiveTime()
  if (!beatmap) return null
  const started = ms >= beatmap.timing.songStartMs + beatmap.timing.offsetMs
  const beat = started ? beatmap.beatGrid().beatAt(ms) : null
  const n = beat ? beatmap.beatGrid().beatsPerBarAt(ms) : beatmap.beatsPerBar
  return (
    <div className="live">
      <div className="clock" data-testid="clock">{formatMs(ms)}</div>
      <div className="beats" data-testid="beat-counter">
        {Array.from({ length: n }, (_, i) => (
          <span key={i} className={beat?.beatInBar === i + 1 ? (i === 0 ? 'on accent' : 'on') : ''}>{i + 1}</span>
        ))}
      </div>
      <div className="bar-label">{beat ? `Compás ${beat.bar + 1}` : 'Antes del inicio'}</div>
    </div>
  )
}

/** Cuenta regresiva de 5 s, aviso del modo "marcar inicio" y anuncios del bot. */
function Overlays() {
  const pb = useEditor((s) => s.playback)
  const { marking, announcement } = usePlaybackState(pb)
  const { countdown } = useLiveTime()
  return (
    <>
      {countdown !== null && (
        <div className="countdown" data-testid="countdown">
          <div className="num" key={Math.ceil(countdown)}>{Math.ceil(countdown)}</div>
          <div className="hint">{marking ? 'Prepárate para marcar el inicio' : 'La canción empieza en…'}</div>
        </div>
      )}
      {marking && countdown === null && (
        <div className="mark-banner">
          <span>Pulsa <kbd>I</kbd> cuando empiece la música</span>
          <button className="primary" onClick={A.markSongStart}>¡Ahora!</button>
        </div>
      )}
      {announcement && (
        <div className="announce" data-testid="announcement">
          <span className="bot">BOT</span> {announcement.text}
          {announcement.count !== undefined && (
            <span className="count-in" key={announcement.count} data-testid="count-in">{announcement.count}</span>
          )}
        </div>
      )}
    </>
  )
}

function TopBar({ onBack }: { onBack: () => void }) {
  const s = useEditor()
  const { playing, marking } = usePlaybackState(s.playback)
  if (!s.beatmap || !s.song) return null
  return (
    <header className="topbar">
      <button className="ghost" onClick={onBack} title="Volver a la biblioteca">← Biblioteca</button>
      <div className="title">
        <strong>{s.song.title}</strong>
        <span>{s.song.artist ?? 'Artista desconocido'} · [{s.beatmap.name}]</span>
      </div>
      <ModeSwitch />
      <div className="transport">
        <button onClick={() => A.seekTo(0)} title="Al principio (Inicio)">⏮</button>
        <button className="play" data-testid="play" onClick={() => void A.togglePlay()} title="Reproducir / pausar (Espacio)">
          {playing ? '❚❚' : '▶'}
        </button>
        <button className="primary" data-testid="play-countdown" onClick={() => void A.playWithCountdown()} title="Cuenta regresiva de 5 s y reproducir desde el inicio (Enter)">
          ▶ 5 s
        </button>
        <button className={marking ? 'active' : ''} data-testid="mark-start" onClick={() => void A.startMarking()} title="5 s para prepararte y marcar el inicio con I">
          Marcar inicio
        </button>
        <select value={s.rate} onChange={(e) => s.setRate(Number(e.target.value))} title="Velocidad">
          {[0.5, 0.75, 1, 1.25, 1.5].map((r) => (
            <option key={r} value={r}>{r}x</option>
          ))}
        </select>
      </div>
      <div className="toggles">
        <span className="bpm-chip" data-testid="bpm-chip">{s.beatmap.bpm} BPM · {s.beatmap.countMode}</span>
        <label className="check"><input type="checkbox" checked={s.botEnabled} onChange={(e) => s.setBot(e.target.checked)} /> Bot</label>
        <label className="check"><input type="checkbox" checked={s.snap} onChange={(e) => s.setSnap(e.target.checked)} /> Ajustar</label>
        <label className="check"><input type="checkbox" checked={s.follow} onChange={(e) => s.setFollow(e.target.checked)} /> Seguir</label>
      </div>
      <div className="edit-actions">
        <button onClick={s.undo} disabled={!s.canUndo} title="Deshacer (Ctrl+Z)">↶</button>
        <button onClick={s.redo} disabled={!s.canRedo} title="Rehacer (Ctrl+Y)">↷</button>
        <button
          onClick={async () => {
            await s.saveNow()
            const path = await window.api.exportBeatmap(s.beatmap!.id)
            if (path) s.notify(`Exportado a ${path}`)
          }}
        >
          Exportar
        </button>
        <span className={`save-state ${s.saveState}`} data-testid="save-state">{SAVE_LABEL[s.saveState]}</span>
      </div>
    </header>
  )
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, select, textarea')) return
      const s = useEditor.getState()
      const k = e.key.toLowerCase()
      if (e.ctrlKey && k === 'z') { e.preventDefault(); e.shiftKey ? s.redo() : s.undo(); return }
      if (e.ctrlKey && k === 'y') { e.preventDefault(); s.redo(); return }
      if (e.ctrlKey && k === 's') { e.preventDefault(); void s.saveVersion('Guardado manual'); return }
      if (k === 'v' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); useScoreUi.getState().toggleMode(); return }
      const scoreMode = useScoreUi.getState().mode === 'score'
      if (scoreMode && scoreKey(e)) { e.preventDefault(); return }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (scoreMode && !SHARED_KEYS.has(k)) return
      const actions: Record<string, () => void> = {
        ' ': () => void A.togglePlay(),
        enter: () => void A.playWithCountdown(),
        i: A.markSongStart,
        c: () => A.addMarkerAt('coro'),
        s: () => A.addMarkerAt('solo'),
        e: () => A.addMarkerAt('estrofa'),
        p: () => A.addMarkerAt('puente'),
        n: A.toggleCountIn,
        b: A.tapTempo,
        delete: A.deleteSelected,
        backspace: A.deleteSelected,
        arrowright: () => A.stepBeats(1),
        arrowleft: () => A.stepBeats(-1),
        home: () => A.seekTo(0),
        '+': () => A.zoomBy(1.25),
        '=': () => A.zoomBy(1.25),
        '-': () => A.zoomBy(0.8),
        escape: () => s.select(null)
      }
      const fn = actions[k]
      if (fn) {
        e.preventDefault()
        fn()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

export function EditorView({ songId, beatmapId, onBack }: { songId: string; beatmapId: string; onBack: () => void }) {
  const [status, setStatus] = useState<string | null>('Cargando audio…')
  const ready = useEditor((s) => s.beatmap?.id === beatmapId)
  const mode = useScoreUi((s) => s.mode)
  useShortcuts()

  useEffect(() => {
    let cancelled = false
    let playback: PlaybackController | null = null
    ;(async () => {
      try {
        const [songs, data, instruments, bytes] = await Promise.all([
          window.api.listSongs(),
          window.api.getBeatmap(beatmapId),
          window.api.listInstruments(),
          window.api.readSongAudio(songId)
        ])
        let song = songs.find((x) => x.id === songId)
        if (!song) throw new Error('Canción no encontrada')
        playback = new PlaybackController(
          () => useEditor.getState().beatmap,
          (m) => announcementText(m, instruments)
        )
        const buffer = await playback.engine.load(toArrayBuffer(bytes))
        setStatus('Dibujando forma de onda…')
        const mono = monoSamples(buffer)
        const peaks = computePeaks(mono, buffer.sampleRate)
        if (!song.analysis) {
          setStatus('Detectando BPM…')
          song = await window.api.updateSongAnalysis(song.id, new BpmDetector().detect(mono, buffer.sampleRate), buffer.duration * 1000)
        }
        if (cancelled) return
        useEditor.getState().open({
          song,
          beatmap: Beatmap.fromData(data),
          instruments,
          peaks,
          durationMs: buffer.duration * 1000,
          playback
        })
        playback.scoreSound = useScoreUi.getState().soundOn
        useScoreUi.getState().setActiveTrack(data.score?.tracks[0]?.id ?? null)
        setStatus(null)
      } catch (err) {
        setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`)
      }
    })()
    return () => {
      cancelled = true
      if (useEditor.getState().playback === playback) void useEditor.getState().close()
      else void playback?.dispose()
    }
  }, [songId, beatmapId])

  if (!ready || status) {
    return (
      <div className="loading">
        <div className="spinner" />
        <p>{status ?? 'Cargando…'}</p>
        <button className="ghost" onClick={onBack}>Volver</button>
      </div>
    )
  }

  return (
    <div className="editor" data-testid="editor">
      <TopBar onBack={onBack} />
      <section className="stage">
        <ChromaticPulse />
        <LiveDisplay />
        <Overlays />
      </section>
      {mode === 'score' ? (
        <>
          <ScoreView />
          <div className="shortcuts">
            <span><kbd>V</kbd> línea de tiempo</span>
            <span><kbd>Espacio</kbd> reproducir</span>
            <span><kbd>A</kbd>–<kbd>G</kbd> nota en el cabezal</span>
            <span><kbd>X</kbd> percusión</span>
            <span><kbd>0</kbd> silencio</span>
            <span><kbd>2</kbd>–<kbd>7</kbd> figura</span>
            <span><kbd>.</kbd> puntillo</span>
            <span><kbd>T</kbd> tresillo</span>
            <span><kbd>↑ ↓</kbd> altura</span>
            <span><kbd>← →</kbd> nota anterior/siguiente</span>
            <span>Clic derecho: borrar</span>
          </div>
          <ScorePalette />
        </>
      ) : (
        <>
      <Timeline />
      <div className="shortcuts">
        <span><kbd>V</kbd> partitura</span>
        <span><kbd>Espacio</kbd> reproducir</span>
        <span><kbd>Enter</kbd> con cuenta 5 s</span>
        <span><kbd>I</kbd> marcar inicio</span>
        <span><kbd>C</kbd> coro</span>
        <span><kbd>S</kbd> solo</span>
        <span><kbd>E</kbd> estrofa</span>
        <span><kbd>P</kbd> puente</span>
        <span><kbd>N</kbd> conteo 1-2-3-4 del bot</span>
        <span><kbd>B</kbd> tempo por toques</span>
        <span><kbd>← →</kbd> pulso</span>
        <span><kbd>Ctrl</kbd>+rueda zoom</span>
        <span><kbd>Alt</kbd>+arrastrar sin ajuste</span>
      </div>
      <div className="bottom">
        <div className="col">
          <MarkerList />
          <ErrorsPanel />
        </div>
        <div className="col">
          <PropertiesPanel />
        </div>
        <div className="col">
          <VersionsPanel />
        </div>
      </div>
        </>
      )}
    </div>
  )
}
