# Beatmaps para Covers

Aplicación de escritorio para preparar y ensayar covers: importas una canción y la app **detecta el BPM y el inicio**, genera un **metrónomo** que cuenta **1-2-3** o **1-2-3-4**, te da una **cuenta regresiva de 5 segundos** y un **bot** que anuncia los **coros** y los **solos** (incluidos instrumentos andinos: quena, zampoña, charango, bombo, etc.). La interfaz está inspirada en el editor de osu!.

![Editor](docs/capturas/editor.png)

> **Estado:** prototipo v0.1. Funciona de punta a punta (importar → detectar → editar → reproducir → guardar). Ver la [hoja de ruta](#hoja-de-ruta-hacia-la-versión-final).

## Funciones

| Función | Cómo se usa |
|---|---|
| Importar canción (MP3, WAV, OGG, FLAC, M4A) | Biblioteca → **+ Importar canción** |
| Detección automática de BPM e inicio | Al importar; se puede **re-analizar** |
| Metrónomo con conteo 1-2-3 / 1-2-3-4 | Panel *Tempo y metrónomo* → *Conteo del bot* |
| Volumen del tic hasta 300 % y 6 sonidos (electrónico, beep suave, madera, cencerro, baqueta, campana) | Panel *Metrónomo* → *Sonido del tic* y **▶ Probar** |
| Cuenta regresiva de 5 s y reproducción desde el inicio | **▶ 5 s** o <kbd>Enter</kbd> |
| Marcar el inicio de la canción | **Marcar inicio**: 5 s para prepararse, luego <kbd>I</kbd> cuando empieza la música |
| Coros, estrofas, puentes, solos | Botón **Agregar sección +** (debajo de la lista), <kbd>C</kbd> <kbd>E</kbd> <kbd>P</kbd> <kbd>S</kbd> o doble clic en un carril |
| Solos por instrumento (andinos y generales) | Seleccionar el solo → *Instrumento* |
| El bot anuncia las secciones (2 pulsos antes) | Casilla **Bot**; texto personalizable por marcador |
| El bot cuenta «uno, dos, tres, cuatro» antes de una sección | <kbd>N</kbd> sobre el marcador seleccionado (o la próxima sección), o la casilla *El bot cuenta antes de empezar* |
| Ajuste fino: BPM ÷2 ×2, offset, tempo por toques | Panel de tempo; <kbd>B</kbd> para marcar el pulso con toques |
| Cambios de tempo a mitad de canción | **+ Cambio de tempo en el cabezal** |
| Deshacer / rehacer | <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> |
| Autoguardado, versiones y restauración | Automático; **Guardar versión** o <kbd>Ctrl</kbd>+<kbd>S</kbd> |
| Exportar beatmap a JSON | **Exportar** |
| **Partitura editable** sincronizada con la canción (pentagrama en clave de sol/fa/do, sistema de piano, percusión, tablatura y rítmica) | Interruptor **Línea de tiempo / 𝄞 Partitura** o tecla <kbd>V</kbd>. Ver [docs/PARTITURAS.md](docs/PARTITURAS.md) |
| Más de 60 instrumentos: batería, guitarras, bajo, timbales, congas, cajón, piano, vientos, voces, andinos (quena, zampoña, charango, bombo legüero...) | Modo partitura → **Agregar instrumento +** |
| Figuras, puntillos, tresillos, silencios, alteraciones; las notas suenan al reproducir | Paleta de notas; <kbd>A</kbd>–<kbd>G</kbd>, <kbd>2</kbd>–<kbd>7</kbd>, <kbd>0</kbd>, <kbd>X</kbd>, clic en el pentagrama |

| Cuenta regresiva | Reproducción con el bot |
|---|---|
| ![Cuenta regresiva](docs/capturas/cuenta-regresiva.png) | ![Reproduciendo](docs/capturas/reproduciendo.png) |

## Requisitos

- **Node.js 20 o superior** (probado con Node 26).
- Windows, macOS o Linux.
- **No hace falta instalar PostgreSQL**: la app trae PostgreSQL embebido ([PGlite](https://pglite.dev)). Si quieres usar un servidor PostgreSQL, ver abajo.

## Instalación y uso

```powershell
npm install
npm run dev
```

- `npm run dev`: abre la app con recarga en caliente.
- `npm run build` + `npm start`: versión compilada.
- `npm test`: pruebas unitarias y de base de datos (26 pruebas).
- `npm run test:e2e`: compila y prueba la app real de punta a punta (importa una canción sintética, edita, usa la cuenta regresiva, reinicia y comprueba que los datos persisten). Guarda capturas en `test-results/screens/`.

> **npm 11 o superior:** si `npm install` avisa de *install scripts* bloqueados, ejecuta `npm install-scripts approve electron esbuild` y luego `npm rebuild electron esbuild`. Electron necesita su script para descargar el binario.

### Crear el ejecutable de Windows (.exe)

```powershell
npm run dist
```

Genera `dist/Beatmaps-para-Covers-Setup-<versión>.exe`, un instalador que crea accesos directos en el escritorio y en el menú Inicio. Si solo quieres la carpeta lista para abrir sin instalar, usa `npm run dist:dir` y abre `dist/win-unpacked/Beatmaps para Covers.exe`.

> **Error «Cannot create symbolic link» al empaquetar:** `electron-builder` intenta extraer herramientas de macOS que no hacen falta en Windows. Activa el *Modo de desarrollador* de Windows (Configuración → Sistema → Para programadores) o ejecuta la terminal como administrador una vez.

## Base de datos: PostgreSQL + JSONB

- **Por defecto:** PostgreSQL embebido en la carpeta de datos de la app (`%APPDATA%\Beatmaps para Covers\pgdata` en Windows).
- **Servidor PostgreSQL:** define `DATABASE_URL` antes de abrir la app:

  ```powershell
  $env:DATABASE_URL = "postgres://usuario:clave@localhost:5432/beatmaps"; npm run dev
  ```

Las migraciones se aplican solas al arrancar. El esquema es híbrido: columnas relacionales para canciones, usuarios y relaciones; **JSONB** para el documento del beatmap (timing, metrónomo, marcadores), con índice **GIN**. Ejemplo de consulta:

```sql
-- Beatmaps que tienen un solo de quena
SELECT id, name FROM beatmaps
WHERE data @> '{"markers":[{"type":"solo","instrument":"quena"}]}';
```

El audio **no** se guarda en la base: se copia a `audio/<sha256>.<ext>` dentro de la carpeta de datos.

## Arquitectura

Electron + React + TypeScript. Ver **[docs/ARQUITECTURA.md](docs/ARQUITECTURA.md)** para el diagrama de clases completo.

```
src/
  shared/     Dominio puro, usado por main y renderer
    domain/     Beatmap (inmutable), BeatGrid, BeatmapValidator, tipos, catálogo de instrumentos
    analysis/   BpmDetector (energía + autocorrelación), forma de onda
    editor/     Command + CommandHistory (deshacer/rehacer)
    ipc.ts      Contrato tipado entre ventana y proceso main
  main/       Proceso principal (Node.js)
    db/           IDatabase → PgliteDatabase | PgServerDatabase, migraciones
    repositories/ Song, Beatmap, BeatmapVersion, Instrument
    services/     SongService, BeatmapService, AudioStorage
    ipc/          Registro de los canales IPC
  preload/    Expone window.api (aislado, sin Node en la ventana)
  renderer/   Interfaz React
    audio/        AudioEngine, Metronome, BotAnnouncer, PlaybackController
    editor/       Store (zustand), acciones y atajos
    timeline/     TimelineRenderer (canvas)
    components/   Biblioteca, Editor, Línea de tiempo, Paneles
tests/
  unit/       Dominio, detector de BPM, comandos, PostgreSQL real (PGlite)
  e2e/        App Electron completa con Playwright
```

## Hoja de ruta hacia la versión final

| Área | Prototipo (v0.1) | Versión final |
|---|---|---|
| Detección de BPM | TypeScript (energía + autocorrelación); exacta con ritmo marcado | Proceso Python (librosa/essentia) con detección de cambios de tempo y de secciones |
| Detección automática de coros y solos | Manual (el usuario los marca) | Sugerencias automáticas por similitud y timbre |
| Velocidad de reproducción | Cambia también el tono | Time-stretch sin cambio de tono |
| Voz del bot | Voz del sistema (`speechSynthesis`) | Voces pregrabadas o TTS configurable; conteo hablado opcional |
| Usuarios | Un usuario local | Inicio de sesión y colaboración (PostgreSQL servidor) |
| Instalador | `npm run dev` / `npm start` | `electron-builder` (instalador .exe firmado) |
| Importar beatmaps | Solo exportar JSON | Exportar e importar |
| Rendimiento del editor | Canvas 2D | WebGL (PixiJS) para miles de marcadores |
