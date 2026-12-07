import { useMemo, useState } from 'react'
import { NOTATION_LABELS, SCORE_CATEGORIES, SCORE_INSTRUMENTS, scoreInstrument } from '@shared/score/instruments'
import { fretOf, MAX_FRET, NOTE_VALUES, noteName } from '@shared/score/music'
import type { Notation } from '@shared/score/types'
import { useEditor } from '../editor/editorStore'
import * as S from '../score/scoreActions'
import { useScoreUi } from '../score/scoreStore'

const HEAD_ICON = { normal: '●', x: '✕', xo: '⊗', triangle: '▲', diamond: '◆' } as const

/** Columna 1: instrumentos (pistas) de la partitura. */
function TracksPanel() {
  const tracks = useEditor((s) => s.beatmap?.score.tracks ?? [])
  const activeId = useScoreUi((s) => s.activeTrackId)
  const setActive = useScoreUi((s) => s.setActiveTrack)
  const [picking, setPicking] = useState(tracks.length === 0)
  const [query, setQuery] = useState('')
  const current = tracks.find((t) => t.id === activeId) ?? tracks[0]

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return SCORE_INSTRUMENTS.filter((i) => !q || `${i.name} ${i.category}`.toLowerCase().includes(q))
  }, [query])

  return (
    <div className="panel">
      <h3>Instrumentos <span className="count">{tracks.length}</span></h3>
      <ul className="track-list" data-testid="track-list">
        {tracks.map((t) => {
          const def = scoreInstrument(t.instrument)
          return (
            <li key={t.id} className={t.id === current?.id ? 'selected' : ''} onClick={() => setActive(t.id)}>
              <div className="track-head">
                <span className="swatch" style={{ background: def.color }} />
                <strong>{t.name}</strong>
                <span className="muted">{t.notes.length} notas</span>
                <button
                  className="danger small"
                  title="Borrar pista"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (t.notes.length === 0 || confirm(`¿Borrar la pista "${t.name}" y sus ${t.notes.length} notas?`)) S.deleteTrack(t.id)
                  }}
                >
                  ✕
                </button>
              </div>
              {t.id === current?.id && (
                <div className="track-opts" onClick={(e) => e.stopPropagation()}>
                  <label>Notación
                    <select data-testid="notation-select" value={t.notation} onChange={(e) => S.patchTrack(t.id, { notation: e.target.value as Notation })}>
                      {def.notations.map((n) => (
                        <option key={n} value={n}>{NOTATION_LABELS[n]}</option>
                      ))}
                    </select>
                  </label>
                  <label>Volumen
                    <input type="range" min={0} max={1.5} step={0.05} value={t.volume} onChange={(e) => S.patchTrack(t.id, { volume: Number(e.target.value) }, `vol-${t.id}`)} />
                  </label>
                  <div className="row-buttons">
                    <label className="check"><input type="checkbox" checked={t.muted} onChange={(e) => S.patchTrack(t.id, { muted: e.target.checked })} /> Silenciar</label>
                    {def.transpose ? (
                      <label className="check" title="Ver la nota escrita para el instrumento (no la que suena)">
                        <input type="checkbox" checked={t.transposing} onChange={(e) => S.patchTrack(t.id, { transposing: e.target.checked })} /> Notación transpositora
                      </label>
                    ) : null}
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <button className="primary add-section-btn" data-testid="add-instrument" onClick={() => setPicking((p) => !p)}>
        Agregar instrumento +
      </button>
      {picking && (
        <div className="instrument-picker" data-testid="instrument-picker">
          <input placeholder={`Buscar entre ${SCORE_INSTRUMENTS.length} instrumentos…`} value={query} onChange={(e) => setQuery(e.target.value)} />
          {SCORE_CATEGORIES.map((cat) => {
            const items = filtered.filter((i) => i.category === cat)
            if (items.length === 0) return null
            return (
              <div key={cat} className="inst-cat">
                <h4>{cat}</h4>
                <div className="inst-grid">
                  {items.map((i) => (
                    <button
                      key={i.key}
                      data-testid={`inst-${i.key}`}
                      title={NOTATION_LABELS[i.notation]}
                      onClick={() => {
                        S.addInstrumentTrack(i.key)
                        setPicking(false)
                        setQuery('')
                      }}
                    >
                      <span className="swatch" style={{ background: i.color }} />
                      {i.name}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Columna 2: tipos de notas y herramienta de escritura. */
function NotesPanel() {
  const ui = useScoreUi()
  const tracks = useEditor((s) => s.beatmap?.score.tracks ?? [])
  const playback = useEditor((s) => s.playback)
  const track = tracks.find((t) => t.id === ui.activeTrackId) ?? tracks[0]
  const def = track ? scoreInstrument(track.instrument) : null
  const pitched = !!def && !def.pieces

  return (
    <div className="panel notes-panel" data-testid="notes-panel">
      <h3>Figuras</h3>
      <div className="value-grid">
        {NOTE_VALUES.map((v) => (
          <button key={v.value} data-testid={`value-${v.value}`} className={ui.value === v.value ? 'active' : ''} onClick={() => S.chooseValue(v.value)} title={`${v.label} (tecla ${v.key})`}>
            <span className="glyph">{ui.rest ? v.restGlyph : v.glyph}</span>
            <span>{v.label}</span>
            <kbd>{v.key}</kbd>
          </button>
        ))}
      </div>
      <div className="row-buttons">
        <button className={ui.dots ? 'active' : ''} onClick={S.toggleDots} title="Puntillo: alarga la mitad (tecla .)">
          {ui.dots === 2 ? 'Doble puntillo' : 'Puntillo'} <kbd>.</kbd>
        </button>
        <button className={ui.triplet ? 'active' : ''} onClick={S.toggleTriplet} title="Tresillo: 3 en el lugar de 2 (tecla T)">Tresillo <kbd>T</kbd></button>
        <button data-testid="tool-rest" className={ui.rest ? 'active' : ''} onClick={() => ui.setTool({ rest: !ui.rest })} title="Escribir silencios (tecla R)">Silencio <kbd>R</kbd></button>
      </div>

      {pitched && track?.notation !== 'tab' && (
        <>
          <h3>Alteración</h3>
          <div className="row-buttons">
            {([[-1, '♭ Bemol'], [0, '♮ Natural'], [1, '♯ Sostenido']] as const).map(([acc, label]) => (
              <button key={acc} className={ui.accidental === acc ? 'active' : ''} onClick={() => ui.setTool({ accidental: acc })}>{label}</button>
            ))}
          </div>
        </>
      )}

      {def?.pieces && (
        <>
          <h3>Elementos de {def.name.toLowerCase()}</h3>
          <div className="piece-grid">
            {def.pieces.map((p) => (
              <button key={p.key} data-testid={`piece-${p.key}`} className={(ui.piece ?? def.pieces![0].key) === p.key ? 'active' : ''} onClick={() => ui.setTool({ piece: p.key, rest: false })}>
                <span className="head">{HEAD_ICON[p.head]}</span> {p.label}
              </button>
            ))}
          </div>
        </>
      )}

      {track?.notation === 'tab' && def?.tuning && (
        <>
          <h3>Tablatura</h3>
          <label>Traste al hacer clic
            <input type="number" min={0} max={MAX_FRET} value={ui.fret} onChange={(e) => ui.setTool({ fret: Math.max(0, Math.min(MAX_FRET, Number(e.target.value) || 0)) })} />
          </label>
          <p className="muted hint">Con una nota elegida, escribe su traste con los números (dos dígitos seguidos = 10 a 24).</p>
        </>
      )}

      <label className="check sound-toggle">
        <input
          type="checkbox"
          checked={ui.soundOn}
          onChange={(e) => {
            ui.setSound(e.target.checked)
            if (playback) playback.scoreSound = e.target.checked
          }}
        />
        Sonido de la partitura al reproducir
      </label>
      <p className="muted hint">
        Clic en el pentagrama: nota en ese lugar · arrastrar: mover · clic derecho: borrar · <kbd>A</kbd>–<kbd>G</kbd>: nota en el cabezal ·{' '}
        <kbd>X</kbd>: elemento de percusión · <kbd>0</kbd>: silencio · <kbd>↑</kbd><kbd>↓</kbd>: altura · <kbd>Ctrl</kbd>+<kbd>↑</kbd>: octava · <kbd>V</kbd>: volver a la línea de tiempo
      </p>
    </div>
  )
}

/** Columna 3: la nota seleccionada y herramientas de la pista. */
function SelectedNotePanel() {
  const beatmap = useEditor((s) => s.beatmap)
  const selectedId = useScoreUi((s) => s.selectedNoteId)
  const activeId = useScoreUi((s) => s.activeTrackId)
  void activeId
  const sel = beatmap && selectedId ? S.selectedNote() : null
  const track = S.activeTrack()

  let title = 'Ninguna nota elegida'
  let where = ''
  if (sel && beatmap) {
    const def = scoreInstrument(sel.track.instrument)
    if (sel.note.rest) title = 'Silencio'
    else if (def.pieces) title = def.pieces.find((p) => p.key === sel.note.piece)?.label ?? 'Golpe'
    else if (sel.note.pitch !== undefined) {
      title = noteName(sel.note.pitch, sel.note.spelling ?? 'sharp')
      const f = sel.track.notation === 'tab' && def.tuning ? fretOf(sel.note, def.tuning) : null
      if (f) title += ` · cuerda ${f.string + 1}, traste ${f.fret}`
    }
    const grid = beatmap.beatGrid()
    const b = grid.beatAt(grid.timeAtBeat(sel.note.beat) + 0.5)
    const frac = sel.note.beat - Math.floor(sel.note.beat + 1e-6)
    where = `Compás ${b.bar + 1}, tiempo ${b.beatInBar}${frac > 0.01 ? ` + ${Math.round(frac * 100) / 100}` : ''}`
  }

  return (
    <div className="panel" data-testid="selected-note">
      <h3>Nota elegida</h3>
      <div className="note-title" data-testid="selected-note-name">{title}</div>
      {sel && (
        <>
          <p className="muted">{where}</p>
          <div className="row2">
            <label>Figura
              <select value={sel.note.value} onChange={(e) => S.patchSelectedNote({ value: e.target.value as typeof sel.note.value })}>
                {NOTE_VALUES.map((v) => (
                  <option key={v.value} value={v.value}>{v.label}</option>
                ))}
              </select>
            </label>
            <label>Intensidad
              <input type="range" min={0.1} max={1} step={0.05} value={sel.note.velocity ?? 0.8} onChange={(e) => S.patchSelectedNote({ velocity: Number(e.target.value) }, `vel-${sel.note.id}`)} />
            </label>
          </div>
          <div className="row-buttons">
            {!sel.note.rest && (
              <>
                <button onClick={() => S.moveSelected(1)} title="Subir (↑)">↑ Subir</button>
                <button onClick={() => S.moveSelected(-1)} title="Bajar (↓)">↓ Bajar</button>
              </>
            )}
            <button className="danger" onClick={S.deleteSelectedNote}>Borrar nota</button>
          </div>
        </>
      )}
      {track && (
        <>
          <h3>Pista: {track.name}</h3>
          <div className="row-buttons">
            <button onClick={() => S.transposeActive(-12)}>−8va</button>
            <button onClick={() => S.transposeActive(-1)}>−½ tono</button>
            <button onClick={() => S.transposeActive(1)}>+½ tono</button>
            <button onClick={() => S.transposeActive(12)}>+8va</button>
          </div>
          <div className="row-buttons">
            <button
              className="danger"
              onClick={() => {
                if (track.notes.length === 0 || confirm(`¿Borrar las ${track.notes.length} notas de "${track.name}"? Se puede deshacer con Ctrl+Z.`)) S.clearActiveTrack()
              }}
            >
              Vaciar pista
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/** Panel inferior en modo partitura (reemplaza a secciones / propiedades / versiones). */
export function ScorePalette() {
  return (
    <div className="bottom score-bottom">
      <div className="col">
        <TracksPanel />
      </div>
      <div className="col">
        <NotesPanel />
      </div>
      <div className="col">
        <SelectedNotePanel />
      </div>
    </div>
  )
}
