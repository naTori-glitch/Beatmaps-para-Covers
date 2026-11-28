import { useState } from 'react'
import { MARKER_TYPES } from '@shared/domain/types'
import { countInLabel } from '@shared/domain/countIn'
import { useEditor } from '../editor/editorStore'
import { addMarkerAt, seekTo } from '../editor/actions'
import { formatMs, markerColor, markerTypeInfo } from '../lib/format'

/** Botón "Agregar sección +": abre un menú con todos los tipos y lo agrega en el cabezal. */
function AddSection() {
  const [open, setOpen] = useState(false)
  return (
    <div className="add-section">
      <button className="primary add-section-btn" data-testid="add-section" onClick={() => setOpen((o) => !o)}>
        Agregar sección +
      </button>
      {open && (
        <>
          <div className="add-section-menu" data-testid="add-section-menu">
            {MARKER_TYPES.map((t) => (
              <button
                key={t.type}
                onClick={() => {
                  addMarkerAt(t.type)
                  setOpen(false)
                }}
              >
                <span className="swatch" style={{ background: t.color }} />
                {t.label}
              </button>
            ))}
          </div>
          <p className="muted hint">Se agrega en la posición del cabezal, con 4 compases de duración.</p>
        </>
      )}
    </div>
  )
}

export function MarkerList() {
  const { beatmap, instruments, selectedId, select } = useEditor()
  if (!beatmap) return null
  const grid = beatmap.beatGrid()
  return (
    <div className="panel">
      <h3>Secciones y solos <span className="count">{beatmap.markers.length}</span></h3>
      {beatmap.markers.length === 0 ? (
        <p className="muted">
          Doble clic en un carril, o pulsa <kbd>C</kbd> (coro), <kbd>S</kbd> (solo), <kbd>E</kbd> (estrofa), <kbd>P</kbd> (puente).
        </p>
      ) : (
        <ul className="marker-list" data-testid="marker-list">
          {beatmap.markers.map((m) => (
            <li
              key={m.id}
              className={m.id === selectedId ? 'selected' : ''}
              onClick={() => {
                select(m.id)
                seekTo(m.startMs)
              }}
            >
              <span className="swatch" style={{ background: markerColor(m, instruments) }} />
              <span className="name">{m.label}</span>
              <span className="type">{markerTypeInfo(m.type).label}</span>
              <span className="time">{formatMs(m.startMs, false)}–{formatMs(m.endMs, false)}</span>
              {m.announce && <span title="El bot lo anuncia">🔊</span>}
              {m.countIn && <span className="chip count-chip" title="El bot cuenta antes de empezar">{countInLabel(grid, m.startMs)}</span>}
            </li>
          ))}
        </ul>
      )}
      <AddSection />
    </div>
  )
}

export function ErrorsPanel() {
  const errors = useEditor((s) => s.errors)
  if (errors.length === 0) return null
  return (
    <div className="panel errors" data-testid="errors">
      <h3>Hay que corregir antes de guardar</h3>
      <ul>
        {errors.map((e, i) => (
          <li key={i}>{e.message}</li>
        ))}
      </ul>
    </div>
  )
}

export function VersionsPanel() {
  const { versions, saveVersion, restoreVersion } = useEditor()
  const [note, setNote] = useState('')
  return (
    <div className="panel">
      <h3>Versiones</h3>
      <div className="row-buttons">
        <input placeholder="Nota (opcional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <button
          className="primary"
          onClick={async () => {
            await saveVersion(note)
            setNote('')
          }}
        >
          Guardar versión
        </button>
      </div>
      <ul className="version-list">
        {versions.map((v) => (
          <li key={v.id}>
            <span className="vnum">v{v.versionNumber}</span>
            <span className="name">{v.note || 'Sin nota'}</span>
            <span className="time">{new Date(v.createdAt).toLocaleString()}</span>
            <button
              className="small"
              onClick={() => {
                if (confirm(`¿Restaurar la versión ${v.versionNumber}? El estado actual se guarda como versión antes.`)) void restoreVersion(v.id)
              }}
            >
              Restaurar
            </button>
          </li>
        ))}
        {versions.length === 0 && <li className="muted">Aún no hay versiones guardadas</li>}
      </ul>
    </div>
  )
}
