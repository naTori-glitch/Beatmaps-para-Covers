import { MAX_BPM, MIN_BPM } from '@shared/domain/Beatmap'
import { CLICK_SOUNDS, MARKER_TYPES, MAX_METRONOME_VOLUME, type ClickSound, type Instrument, type Marker, type MarkerType } from '@shared/domain/types'
import { cmd } from '@shared/editor/commands'
import { currentTime, seekTo, snapTime } from '../editor/actions'
import { useEditor } from '../editor/editorStore'
import { announcementText, defaultLabel, formatMs } from '../lib/format'
import { NumberField } from './NumberField'

function InstrumentSelect({ value, instruments, onChange }: { value?: string; instruments: Instrument[]; onChange: (k: string) => void }) {
  const andinos = instruments.filter((i) => i.origin === 'andino')
  const generales = instruments.filter((i) => i.origin !== 'andino')
  return (
    <select data-testid="instrument-select" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      <optgroup label="Andinos">
        {andinos.map((i) => (
          <option key={i.key} value={i.key}>{i.name}</option>
        ))}
      </optgroup>
      <optgroup label="Generales">
        {generales.map((i) => (
          <option key={i.key} value={i.key}>{i.name}</option>
        ))}
      </optgroup>
    </select>
  )
}

function MarkerProps({ m }: { m: Marker }) {
  const { run, instruments, select } = useEditor()
  const update = (patch: Partial<Omit<Marker, 'id'>>, group?: string) => run(cmd.updateMarker(m.id, patch, group))
  // Si la etiqueta era la automática, se actualiza al cambiar tipo o instrumento.
  const autoLabel = m.label === defaultLabel(m.type, m.instrument, instruments)

  const setType = (type: MarkerType) => {
    const instrument = type === 'solo' ? m.instrument ?? 'quena' : undefined
    update({ type, instrument, ...(autoLabel ? { label: defaultLabel(type, instrument, instruments) } : {}) })
  }
  const setInstrument = (instrument: string) =>
    update({ instrument, ...(autoLabel ? { label: defaultLabel('solo', instrument, instruments) } : {}) })

  return (
    <div className="props" data-testid="marker-props">
      <h3>Marcador</h3>
      <label>Tipo
        <select data-testid="marker-type" value={m.type} onChange={(e) => setType(e.target.value as MarkerType)}>
          {MARKER_TYPES.map((t) => (
            <option key={t.type} value={t.type}>{t.label}</option>
          ))}
        </select>
      </label>
      {m.type === 'solo' && (
        <label>Instrumento
          <InstrumentSelect value={m.instrument} instruments={instruments} onChange={setInstrument} />
        </label>
      )}
      <label>Etiqueta
        <input value={m.label} onChange={(e) => update({ label: e.target.value }, `label-${m.id}`)} />
      </label>
      <div className="row2">
        <label>Inicio (s)
          <NumberField value={m.startMs / 1000} decimals={3} step={0.01} min={0} onCommit={(v) => update({ startMs: v * 1000 })} />
        </label>
        <label>Fin (s)
          <NumberField value={m.endMs / 1000} decimals={3} step={0.01} min={0} onCommit={(v) => update({ endMs: v * 1000 })} />
        </label>
      </div>
      <div className="row-buttons">
        <button onClick={() => update({ startMs: snapTime(m.startMs, true), endMs: snapTime(m.endMs, true) })}>Ajustar a pulso</button>
        <button onClick={() => update({ startMs: Math.round(currentTime()) })}>Inicio = cabezal</button>
        <button onClick={() => update({ endMs: Math.round(currentTime()) })}>Fin = cabezal</button>
      </div>
      <label className="check">
        <input type="checkbox" checked={m.announce} onChange={(e) => update({ announce: e.target.checked })} />
        El bot anuncia esta sección
      </label>
      <label className="check">
        <input type="checkbox" data-testid="count-in-toggle" checked={!!m.countIn} onChange={(e) => update({ countIn: e.target.checked })} />
        El bot cuenta antes de empezar (atajo <kbd>N</kbd>)
      </label>
      {m.announce && (
        <label>Texto del anuncio
          <input
            placeholder={announcementText({ ...m, announceText: undefined }, instruments)}
            value={m.announceText ?? ''}
            onChange={(e) => update({ announceText: e.target.value || undefined }, `announce-${m.id}`)}
          />
        </label>
      )}
      <div className="row-buttons">
        <button onClick={() => seekTo(m.startMs - 2000)}>Escuchar</button>
        <button className="danger" onClick={() => { run(cmd.removeMarker(m.id)); select(null) }}>Borrar</button>
      </div>
    </div>
  )
}

function BeatmapProps() {
  const { beatmap, run, song, playback } = useEditor()
  if (!beatmap) return null
  const t = beatmap.timing
  const candidates = song?.analysis?.candidates ?? []
  const { volume } = beatmap.metronome
  const sound = beatmap.metronome.sound ?? 'electronico'

  return (
    <div className="props" data-testid="beatmap-props">
      <h3>Tempo y metrónomo</h3>
      <label>Nombre
        <input value={beatmap.name} onChange={(e) => run(cmd.rename(e.target.value, 'rename'))} />
      </label>
      <div className="row2">
        <label>BPM <span className={`chip ${t.bpmSource}`}>{t.bpmSource === 'auto' ? 'detectado' : 'manual'}</span>
          <NumberField testId="bpm-input" value={beatmap.bpm} decimals={1} step={0.1} min={MIN_BPM} max={MAX_BPM} onCommit={(v) => run(cmd.setBpm(v))} />
        </label>
        <label>Conteo del bot
          <select data-testid="count-select" value={beatmap.beatsPerBar} onChange={(e) => run(cmd.setBeatsPerBar(Number(e.target.value)))}>
            {[2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>{Array.from({ length: n }, (_, i) => i + 1).join('-')} ({n}/4)</option>
            ))}
          </select>
        </label>
      </div>
      <div className="row-buttons">
        <button onClick={() => run(cmd.setBpm(beatmap.bpm / 2))}>÷2</button>
        <button onClick={() => run(cmd.setBpm(beatmap.bpm * 2))}>×2</button>
        {candidates.map((c) => (
          <button key={c} className={c === beatmap.bpm ? 'active' : ''} onClick={() => run(cmd.setBpm(c))}>{c}</button>
        ))}
      </div>
      <div className="row2">
        <label>Inicio de la canción (s)
          <NumberField value={t.songStartMs / 1000} decimals={3} step={0.01} min={0} onCommit={(v) => run(cmd.setSongStart(v * 1000))} />
        </label>
        <label>Offset metrónomo (ms)
          <NumberField value={t.offsetMs} step={1} min={-500} max={500} onCommit={(v) => run(cmd.setOffset(v))} />
        </label>
      </div>
      <input
        type="range"
        min={-200}
        max={200}
        value={t.offsetMs}
        onChange={(e) => run(cmd.setOffset(Number(e.target.value), 'offset-slider'))}
      />
      {song?.analysis && (
        <div className="row-buttons">
          <button onClick={() => run(cmd.setSongStart(song.analysis!.firstBeatMs))}>
            Usar inicio detectado ({formatMs(song.analysis.firstBeatMs)})
          </button>
        </div>
      )}
      <h3>Metrónomo</h3>
      <div className="row2">
        <label className="check">
          <input type="checkbox" checked={beatmap.metronome.enabled} onChange={(e) => run(cmd.setMetronome({ enabled: e.target.checked }))} />
          Activado
        </label>
        <label>Subdivisión
          <select value={beatmap.metronome.subdivision} onChange={(e) => run(cmd.setMetronome({ subdivision: Number(e.target.value) as 1 | 2 | 4 }))}>
            <option value={1}>Negras</option>
            <option value={2}>Corcheas</option>
            <option value={4}>Semicorcheas</option>
          </select>
        </label>
      </div>
      <div className="row2">
        <label>Sonido del tic
          <select
            data-testid="click-sound"
            value={sound}
            onChange={(e) => {
              const next = e.target.value as ClickSound
              run(cmd.setMetronome({ sound: next }))
              void playback?.metronome.preview(next, volume)
            }}
          >
            {CLICK_SOUNDS.map((c) => (
              <option key={c.sound} value={c.sound}>{c.label}</option>
            ))}
          </select>
        </label>
        <label>&nbsp;
          <button onClick={() => void playback?.metronome.preview(sound, volume)}>▶ Probar</button>
        </label>
      </div>
      <label>Volumen del clic
        <div className="volume-row">
          <input
            type="range"
            data-testid="click-volume"
            min={0}
            max={MAX_METRONOME_VOLUME}
            step={0.05}
            value={volume}
            onChange={(e) => run(cmd.setMetronome({ volume: Number(e.target.value) }, 'metro-volume'))}
            onPointerUp={(e) => void playback?.metronome.preview(sound, Number(e.currentTarget.value))}
          />
          <output className={volume > 1 ? 'loud' : ''}>{Math.round(volume * 100)} %</output>
        </div>
      </label>
      <h3>Cambios de tempo</h3>
      <div className="row-buttons">
        <button
          onClick={() => {
            const at = snapTime(currentTime(), true)
            const bpmHere = Math.round((60000 / beatmap.beatGrid().intervalAt(at)) * 10) / 10
            run(cmd.addTempoChange(at, bpmHere))
          }}
        >
          + Cambio de tempo en el cabezal
        </button>
      </div>
      <ul className="tempo-list">
        {beatmap.timingPoints.slice(1).map((tp) => (
          <li key={tp.timeMs}>
            <span>{formatMs(tp.timeMs)}</span>
            <NumberField value={tp.bpm} decimals={1} step={0.1} min={MIN_BPM} max={MAX_BPM} suffix="BPM" onCommit={(v) => run(cmd.addTempoChange(tp.timeMs, v))} />
            <button className="danger small" onClick={() => run(cmd.removeTempoChange(tp.timeMs))}>✕</button>
          </li>
        ))}
        {beatmap.timingPoints.length === 1 && <li className="muted">Sin cambios de tempo</li>}
      </ul>
    </div>
  )
}

export function PropertiesPanel() {
  const marker = useEditor((s) => (s.selectedId ? s.beatmap?.marker(s.selectedId) : undefined))
  return marker ? <MarkerProps m={marker} /> : <BeatmapProps />
}
