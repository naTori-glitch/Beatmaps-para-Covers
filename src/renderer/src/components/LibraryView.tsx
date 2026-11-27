import { useCallback, useEffect, useState } from 'react'
import type { BeatmapSummary, SongData } from '@shared/domain/types'
import { useEditor } from '../editor/editorStore'
import { analyzeSong } from '../lib/analyzeSong'
import { formatMs } from '../lib/format'

interface Props {
  onOpen: (songId: string, beatmapId: string) => void
}

/** Pantalla de selección de canciones, al estilo del "song select" de osu!. */
export function LibraryView({ onOpen }: Props) {
  const notify = useEditor((s) => s.notify)
  const [songs, setSongs] = useState<SongData[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [beatmaps, setBeatmaps] = useState<BeatmapSummary[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [filter, setFilter] = useState('')

  const selected = songs.find((s) => s.id === selectedId) ?? null

  const refresh = useCallback(async (select?: string) => {
    const list = await window.api.listSongs()
    setSongs(list)
    setSelectedId((cur) => select ?? (cur && list.some((s) => s.id === cur) ? cur : list[0]?.id ?? null))
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    if (!selectedId) return setBeatmaps([])
    void window.api.listBeatmaps(selectedId).then(setBeatmaps)
  }, [selectedId, songs])

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label)
    try {
      await fn()
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const importSong = () =>
    run('Importando…', async () => {
      const res = await window.api.importSong()
      if (!res) return
      let song = res.song
      if (res.duplicate) notify('Esa canción ya estaba en la biblioteca')
      if (!song.analysis) {
        setBusy('Detectando BPM e inicio…')
        song = await analyzeSong(song)
      }
      const existing = await window.api.listBeatmaps(song.id)
      if (existing.length === 0) await window.api.createBeatmap(song.id, 'Versión principal')
      await refresh(song.id)
      if (!res.duplicate) notify(`"${song.title}": ${song.analysis?.bpm} BPM detectados`)
    })

  const reanalyze = (song: SongData) =>
    run('Detectando BPM e inicio…', async () => {
      const updated = await analyzeSong(song)
      await refresh(updated.id)
      notify(`Nuevo análisis: ${updated.analysis?.bpm} BPM. Los beatmaps existentes no cambian.`)
    })

  const createBeatmap = (song: SongData) =>
    run('Creando…', async () => {
      const bm = await window.api.createBeatmap(song.id, newName || `Versión ${beatmaps.length + 1}`)
      setNewName('')
      onOpen(song.id, bm.id)
    })

  const visible = songs.filter((s) => `${s.title} ${s.artist ?? ''}`.toLowerCase().includes(filter.toLowerCase()))

  return (
    <div className="library" data-testid="library">
      <header className="lib-header">
        <div className="logo">
          <span className="logo-circle">♪</span>
          <div>
            <strong>Beatmaps para Covers</strong>
            <span>Metrónomo, cuenta regresiva y secciones para ensayar covers</span>
          </div>
        </div>
        <input className="search" placeholder="Buscar canción…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button className="primary big" data-testid="import" onClick={importSong} disabled={!!busy}>
          + Importar canción
        </button>
      </header>

      {busy && (
        <div className="busy" data-testid="busy">
          <div className="spinner small" /> {busy}
        </div>
      )}

      {songs.length === 0 && !busy ? (
        <div className="empty">
          <div className="logo-circle huge">♪</div>
          <h2>Tu biblioteca está vacía</h2>
          <p>Importa una canción (MP3, WAV, OGG, FLAC o M4A). La app detecta el BPM y el inicio automáticamente.</p>
          <button className="primary big" onClick={importSong}>+ Importar canción</button>
        </div>
      ) : (
        <div className="lib-body">
          <section className="song-detail">
            {selected && (
              <>
                <div className="hero">
                  <div className="hero-title" data-testid="song-title">{selected.title}</div>
                  <div className="hero-artist">{selected.artist ?? 'Artista desconocido'}</div>
                  <div className="stats">
                    <div><span>BPM</span><strong data-testid="song-bpm">{selected.analysis?.bpm ?? '—'}</strong></div>
                    <div><span>Confianza</span><strong>{selected.analysis ? `${Math.round(selected.analysis.confidence * 100)}%` : '—'}</strong></div>
                    <div><span>Duración</span><strong>{formatMs(selected.durationMs, false)}</strong></div>
                    <div><span>Inicio detectado</span><strong>{selected.analysis ? formatMs(selected.analysis.firstBeatMs) : '—'}</strong></div>
                  </div>
                  {selected.analysis && selected.analysis.candidates.length > 1 && (
                    <p className="muted">Otros tempos posibles: {selected.analysis.candidates.slice(1).join(', ')} BPM</p>
                  )}
                </div>

                <h3>Beatmaps</h3>
                <ul className="difficulties" data-testid="beatmap-list">
                  {beatmaps.map((b) => (
                    <li key={b.id}>
                      <div className="diff-info" onClick={() => onOpen(selected.id, b.id)}>
                        <strong>{b.name}</strong>
                        <span>{b.bpm} BPM · {b.markerCount} marcadores · editado {new Date(b.updatedAt).toLocaleString()}</span>
                      </div>
                      <button className="primary" data-testid="open-beatmap" onClick={() => onOpen(selected.id, b.id)}>Editar</button>
                      <button
                        className="danger small"
                        onClick={() => {
                          if (confirm(`¿Borrar el beatmap "${b.name}"? No se puede deshacer.`))
                            void run('Borrando…', async () => {
                              await window.api.deleteBeatmap(b.id)
                              setBeatmaps(await window.api.listBeatmaps(selected.id))
                            })
                        }}
                      >
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="row-buttons">
                  <input placeholder="Nombre del nuevo beatmap" value={newName} onChange={(e) => setNewName(e.target.value)} />
                  <button onClick={() => createBeatmap(selected)}>+ Nuevo beatmap</button>
                  <button className="ghost" onClick={() => reanalyze(selected)}>Re-analizar BPM</button>
                  <button
                    className="danger"
                    onClick={() => {
                      if (confirm(`¿Borrar "${selected.title}" y todos sus beatmaps? No se puede deshacer.`))
                        void run('Borrando…', async () => {
                          await window.api.deleteSong(selected.id)
                          await refresh()
                        })
                    }}
                  >
                    Borrar canción
                  </button>
                </div>
              </>
            )}
          </section>

          <section className="carousel" data-testid="song-list">
            {visible.map((s) => (
              <button key={s.id} className={`song-card ${s.id === selectedId ? 'selected' : ''}`} onClick={() => setSelectedId(s.id)}>
                <strong>{s.title}</strong>
                <span>{s.artist ?? 'Artista desconocido'}</span>
                <span className="meta">{s.analysis ? `${s.analysis.bpm} BPM` : 'sin analizar'} · {formatMs(s.durationMs, false)}</span>
              </button>
            ))}
          </section>
        </div>
      )}
    </div>
  )
}
