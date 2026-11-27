# Arquitectura y estructura de clases

Aplicación de escritorio **Electron + React + TypeScript** con **PostgreSQL + JSONB**.

## 1. Procesos y capas

Electron separa la app en tres procesos. Cada capa solo conoce a la de abajo.

```
┌─────────────────────── Renderer (React, ventana) ───────────────────────┐
│  components/  (vistas: Biblioteca, Editor, Línea de tiempo, Propiedades) │
│  editor/      (EditorStore + CommandHistory: deshacer/rehacer)           │
│  audio/       (AudioEngine, Metronome, BotAnnouncer, PlaybackController) │
│  timeline/    (TimelineRenderer en canvas)                               │
└───────────────────────────────┬──────────────────────────────────────────┘
                                │ window.api  (IPC tipado, preload)
┌───────────────────────────────▼──────── Main (Node.js) ─────────────────┐
│  ipc/           registerIpc: traduce llamadas IPC a servicios            │
│  services/      SongService, BeatmapService, AudioStorage                │
│  repositories/  SongRepository, BeatmapRepository, ...                   │
│  db/            IDatabase → PgliteDatabase | PgServerDatabase            │
└───────────────────────────────┬──────────────────────────────────────────┘
                                │ SQL (JSONB)
                      PostgreSQL (embebido con PGlite o servidor)

shared/  → dominio puro (Beatmap, BeatGrid, BeatmapValidator, BpmDetector)
           usado por main y renderer; sin dependencias de Electron.
```

### Base de datos: dos modos con el mismo SQL

| Modo | Cuándo | Clase |
|---|---|---|
| **Embebido** (por defecto) | Sin configuración. PostgreSQL compilado a WebAssembly (PGlite), datos en la carpeta de la app. El usuario no instala nada. | `PgliteDatabase` |
| **Servidor** | Si existe la variable `DATABASE_URL` (ej. `postgres://usuario:clave@localhost:5432/beatmaps`). | `PgServerDatabase` |

Ambos implementan `IDatabase`, así que los repositorios no cambian.

## 2. Diagrama de clases

```mermaid
classDiagram
  direction LR

  %% ---------- Dominio (shared) ----------
  class Beatmap {
    +id: string
    +songId: string
    +name: string
    +timing: TimingConfig
    +timingPoints: TimingPoint[]
    +metronome: MetronomeSettings
    +markers: Marker[]
    +static createDefault(songId, name, analysis) Beatmap
    +static fromData(data) Beatmap
    +setBpm(bpm) Beatmap
    +setBeatsPerBar(n) Beatmap
    +setSongStart(ms) Beatmap
    +setOffset(ms) Beatmap
    +addTempoChange(ms, bpm) Beatmap
    +addMarker(marker) Beatmap
    +updateMarker(id, patch) Beatmap
    +removeMarker(id) Beatmap
    +beatGrid() BeatGrid
    +toData() BeatmapData
  }
  class TimingConfig {
    +leadInMs: number = 5000
    +songStartMs: number
    +offsetMs: number
    +bpmSource: auto|manual
  }
  class TimingPoint {
    +timeMs: number
    +bpm: number
    +beatsPerBar: number
  }
  class Marker {
    +id: string
    +type: MarkerType
    +startMs: number
    +endMs: number
    +label: string
    +instrument?: string
    +announce: boolean
    +announceText?: string
  }
  class MetronomeSettings {
    +enabled: boolean
    +volume: number
    +subdivision: 1|2|4
  }
  class BeatGrid {
    +beatsBetween(startMs, endMs) Beat[]
    +beatAt(ms) Beat
    +snap(ms, subdivision) number
    +intervalAt(ms) number
  }
  class BeatmapValidator {
    +validate(data, durationMs) ValidationError[]
  }
  class BpmDetector {
    +detect(samples, sampleRate) AnalysisResult
  }
  class Instrument {
    +key: string
    +name: string
    +family: InstrumentFamily
    +origin: andino|general
  }

  Beatmap *-- TimingConfig
  Beatmap *-- "1..*" TimingPoint
  Beatmap *-- MetronomeSettings
  Beatmap *-- "0..*" Marker
  Beatmap ..> BeatGrid : crea
  Marker ..> Instrument : instrument (key)
  BeatmapValidator ..> Beatmap

  %% ---------- Main: datos ----------
  class IDatabase {
    <<interface>>
    +query(sql, params) rows
    +exec(sql)
    +transaction(fn)
    +close()
  }
  class PgliteDatabase
  class PgServerDatabase
  class Migrator {
    +migrate(db)
  }
  IDatabase <|.. PgliteDatabase
  IDatabase <|.. PgServerDatabase
  Migrator ..> IDatabase

  class SongRepository {
    +list() SongData[]
    +get(id) SongData
    +findBySha(sha) SongData
    +insert(song)
    +updateAnalysis(id, analysis, durationMs)
    +delete(id)
  }
  class BeatmapRepository {
    +listBySong(songId) BeatmapSummary[]
    +get(id) BeatmapData
    +insert(data)
    +update(data)
    +findByMarkerInstrument(key)
  }
  class BeatmapVersionRepository {
    +create(beatmapId, note, snapshot)
    +list(beatmapId)
    +get(versionId)
  }
  class InstrumentRepository {
    +list() Instrument[]
  }
  SongRepository --> IDatabase
  BeatmapRepository --> IDatabase
  BeatmapVersionRepository --> IDatabase
  InstrumentRepository --> IDatabase

  %% ---------- Main: servicios ----------
  class AudioStorage {
    +store(filePath) StoredAudio
    +read(fileKey) Buffer
  }
  class SongService {
    +importFile(path) SongData
    +updateAnalysis(id, result, durationMs)
  }
  class BeatmapService {
    +create(songId, name) BeatmapData
    +save(data) BeatmapData
    +saveVersion(id, note)
    +restoreVersion(versionId)
  }
  SongService --> SongRepository
  SongService --> AudioStorage
  BeatmapService --> BeatmapRepository
  BeatmapService --> BeatmapVersionRepository
  BeatmapService --> SongRepository
  BeatmapService ..> BeatmapValidator

  %% ---------- Renderer ----------
  class AudioEngine {
    +load(arrayBuffer) AudioBuffer
    +play(fromMs)
    +pause()
    +currentMs() number
    +setRate(rate)
  }
  class Metronome {
    +start(grid, fromMs)
    +stop()
    +click(time, accent)
  }
  class BotAnnouncer {
    +announce(text)
  }
  class PlaybackController {
    +playWithCountdown()
    +playFrom(ms)
    +markStartMode()
    +pause()
    +onTick(cb)
  }
  class Command {
    <<interface>>
    +label: string
    +execute(b) Beatmap
    +undo(b) Beatmap
  }
  class CommandHistory {
    +run(cmd, b) Beatmap
    +undo(b) Beatmap
    +redo(b) Beatmap
  }
  class EditorStore {
    +beatmap: Beatmap
    +selectedMarkerId
    +playheadMs
    +dispatch(cmd)
    +save()
  }
  class TimelineRenderer {
    +draw(state)
    +hitTest(x, y) Hit
  }
  PlaybackController --> AudioEngine
  PlaybackController --> Metronome
  PlaybackController --> BotAnnouncer
  CommandHistory o-- "0..*" Command
  EditorStore --> CommandHistory
  EditorStore --> Beatmap
  TimelineRenderer ..> BeatGrid
```

## 3. Decisiones de diseño

- **Dominio inmutable.** Cada método de `Beatmap` devuelve una copia nueva. Así funciona deshacer/rehacer sin errores y React detecta los cambios.
- **Patrón Command para editar.** Cada cambio (agregar marcador, cambiar BPM, mover el inicio) es un `Command` con `execute` y `undo`. `CommandHistory` guarda hasta 100 acciones.
- **La rejilla de pulsos se calcula, no se guarda.** En la base solo se guardan BPM, compás, inicio y offset (`timingPoints`); `BeatGrid` genera los pulsos.
- **El detector de BPM es intercambiable.** El prototipo usa un detector en TypeScript (`BpmDetector`, energía + autocorrelación). Para la versión final se puede cambiar por un proceso Python (librosa/essentia) que devuelva el mismo `AnalysisResult`.
- **Dos carriles de marcadores.** "Secciones" (intro, estrofa, coro, puente, outro) y "Solos". No se superponen dentro del mismo carril, pero sí entre carriles (por ejemplo, un solo de charango durante el coro).
- **El audio no va en la base de datos.** Se copia a la carpeta de la app (`audio/<sha256>.<ext>`); la base solo guarda la referencia.

## 4. Esquema PostgreSQL + JSONB

Ver `src/main/db/migrations.ts`. Resumen:

| Tabla | Columnas relacionales | Columna JSONB |
|---|---|---|
| `users` | `id`, `display_name` | — |
| `songs` | `id`, `owner_id`, `title`, `artist`, `duration_ms`, `tags[]` | `audio`, `analysis` |
| `beatmaps` | `id`, `song_id`, `owner_id`, `name`, `schema_version` | `data` (timing, timingPoints, metronome, markers) |
| `beatmap_versions` | `id`, `beatmap_id`, `version_number`, `note` | `snapshot` |
| `instruments` | `key`, `name`, `family`, `origin`, `color` | — |

Índices: `GIN (data jsonb_path_ops)` en `beatmaps` para consultas como "beatmaps con solo de quena":

```sql
SELECT id, name FROM beatmaps
WHERE data @> '{"markers":[{"type":"solo","instrument":"quena"}]}';
```

## 5. Del prototipo a la versión final

| Área | Prototipo (v0.1) | Versión final |
|---|---|---|
| Detección de BPM | TypeScript, energía + autocorrelación | Proceso Python (librosa/essentia) con detección de cambios de tempo |
| Velocidad de reproducción | Cambia también el tono | Time-stretch sin cambio de tono |
| Voz del bot | `speechSynthesis` del sistema | Voces pregrabadas o TTS elegido |
| Usuarios | Un usuario local | Login y colaboración con PostgreSQL servidor |
| Instalador | `npm start` | `electron-builder` (instalador .exe firmado) |
| Importar beatmap | Solo exportar JSON | Exportar e importar |
| Rendimiento del editor | Canvas 2D | WebGL (PixiJS) si hay miles de marcadores |
