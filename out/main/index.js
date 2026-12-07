"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
const node_path = require("node:path");
const electron = require("electron");
const node_crypto = require("node:crypto");
const promises = require("node:fs/promises");
const pg = require("pg");
const DEFAULT_INSTRUMENTS = [
  // Andinos
  { key: "quena", name: "Quena", family: "viento", origin: "andino", color: "#38bdf8" },
  { key: "zampona", name: "Zampoña (siku)", family: "viento", origin: "andino", color: "#22d3ee" },
  { key: "quenacho", name: "Quenacho", family: "viento", origin: "andino", color: "#0ea5e9" },
  { key: "pinkillo", name: "Pinkillo", family: "viento", origin: "andino", color: "#67e8f9" },
  { key: "tarka", name: "Tarka", family: "viento", origin: "andino", color: "#7dd3fc" },
  { key: "charango", name: "Charango", family: "cuerda", origin: "andino", color: "#4ade80" },
  { key: "bombo", name: "Bombo", family: "percusion", origin: "andino", color: "#fb923c" },
  { key: "tinya", name: "Tinya", family: "percusion", origin: "andino", color: "#f97316" },
  { key: "wankara", name: "Wankara", family: "percusion", origin: "andino", color: "#fdba74" },
  // Generales
  { key: "voz", name: "Voz", family: "voz", origin: "general", color: "#f472b6" },
  { key: "guitarra", name: "Guitarra", family: "cuerda", origin: "general", color: "#a78bfa" },
  { key: "bajo", name: "Bajo", family: "cuerda", origin: "general", color: "#8b5cf6" },
  { key: "violin", name: "Violín", family: "cuerda", origin: "general", color: "#c084fc" },
  { key: "bateria", name: "Batería", family: "percusion", origin: "general", color: "#fbbf24" },
  { key: "teclado", name: "Teclado", family: "teclado", origin: "general", color: "#facc15" },
  { key: "saxofon", name: "Saxofón", family: "viento", origin: "general", color: "#2dd4bf" },
  { key: "trompeta", name: "Trompeta", family: "viento", origin: "general", color: "#14b8a6" }
];
function iso(value) {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}
function json(value) {
  return typeof value === "string" ? JSON.parse(value) : value;
}
const LOCAL_USER = "local";
const toDocument = (b) => {
  const { createdAt: _c, updatedAt: _u, ...rest } = b;
  return JSON.stringify(rest);
};
const toBeatmap = (r) => ({
  ...json(r.data),
  id: r.id,
  songId: r.song_id,
  name: r.name,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at)
});
class BeatmapRepository {
  constructor(db) {
    this.db = db;
  }
  async listBySong(songId) {
    const rows = await this.db.query(
      `SELECT id, song_id, name,
              jsonb_array_length(data->'markers')::int AS marker_count,
              (data->'timingPoints'->0->>'bpm')::float8 AS bpm,
              updated_at
       FROM beatmaps WHERE song_id = $1 ORDER BY updated_at DESC`,
      [songId]
    );
    return rows.map((r) => ({
      id: r.id,
      songId: r.song_id,
      name: r.name,
      markerCount: Number(r.marker_count),
      bpm: Number(r.bpm),
      updatedAt: iso(r.updated_at)
    }));
  }
  async get(id) {
    const [row] = await this.db.query("SELECT * FROM beatmaps WHERE id = $1", [id]);
    return row ? toBeatmap(row) : null;
  }
  async insert(data) {
    const [row] = await this.db.query(
      `INSERT INTO beatmaps (id, song_id, owner_id, name, schema_version, data)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb) RETURNING *`,
      [data.id, data.songId, LOCAL_USER, data.name, data.schemaVersion, toDocument(data)]
    );
    return toBeatmap(row);
  }
  async update(data) {
    const [row] = await this.db.query(
      `UPDATE beatmaps SET name = $2, schema_version = $3, data = $4::jsonb, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [data.id, data.name, data.schemaVersion, toDocument(data)]
    );
    return row ? toBeatmap(row) : null;
  }
  async delete(id) {
    await this.db.query("DELETE FROM beatmaps WHERE id = $1", [id]);
  }
  /** Consulta por contenido JSONB (usa el índice GIN): p. ej. todos los solos de quena. */
  async findByMarker(type, instrument) {
    const filter = { markers: [instrument ? { type, instrument } : { type }] };
    const rows = await this.db.query(
      `SELECT id, song_id, name,
              jsonb_array_length(data->'markers')::int AS marker_count,
              (data->'timingPoints'->0->>'bpm')::float8 AS bpm,
              updated_at
       FROM beatmaps WHERE data @> $1::jsonb ORDER BY updated_at DESC`,
      [JSON.stringify(filter)]
    );
    return rows.map((r) => ({
      id: r.id,
      songId: r.song_id,
      name: r.name,
      markerCount: Number(r.marker_count),
      bpm: Number(r.bpm),
      updatedAt: iso(r.updated_at)
    }));
  }
}
function newId(prefix) {
  const time = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${time}${rand}`;
}
const toSummary = (r) => ({
  id: r.id,
  beatmapId: r.beatmap_id,
  versionNumber: r.version_number,
  note: r.note,
  createdAt: iso(r.created_at)
});
class BeatmapVersionRepository {
  constructor(db) {
    this.db = db;
  }
  async create(beatmapId, note, snapshot) {
    return this.db.transaction(async (tx) => {
      const [{ next }] = await tx.query(
        "SELECT COALESCE(MAX(version_number), 0) + 1 AS next FROM beatmap_versions WHERE beatmap_id = $1",
        [beatmapId]
      );
      const [row] = await tx.query(
        `INSERT INTO beatmap_versions (id, beatmap_id, version_number, note, snapshot)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         RETURNING id, beatmap_id, version_number, note, created_at`,
        [newId("bmv"), beatmapId, Number(next), note, JSON.stringify(snapshot)]
      );
      return toSummary(row);
    });
  }
  async list(beatmapId) {
    const rows = await this.db.query(
      `SELECT id, beatmap_id, version_number, note, created_at FROM beatmap_versions
       WHERE beatmap_id = $1 ORDER BY version_number DESC`,
      [beatmapId]
    );
    return rows.map(toSummary);
  }
  async getSnapshot(versionId) {
    const [row] = await this.db.query("SELECT snapshot FROM beatmap_versions WHERE id = $1", [versionId]);
    return row ? json(row.snapshot) : null;
  }
}
class InstrumentRepository {
  constructor(db) {
    this.db = db;
  }
  async list() {
    return this.db.query(
      `SELECT key, name, family, origin, color FROM instruments
       ORDER BY CASE origin WHEN 'andino' THEN 0 ELSE 1 END, name`
    );
  }
  /** Inserta o actualiza el catálogo (agregar un instrumento = agregar una fila). */
  async upsertMany(instruments) {
    await this.db.transaction(async (tx) => {
      for (const i of instruments) {
        await tx.query(
          `INSERT INTO instruments (key, name, family, origin, color) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (key) DO UPDATE SET name = EXCLUDED.name, family = EXCLUDED.family,
             origin = EXCLUDED.origin, color = EXCLUDED.color`,
          [i.key, i.name, i.family, i.origin, i.color]
        );
      }
    });
  }
}
const toSong = (r) => ({
  id: r.id,
  title: r.title,
  artist: r.artist,
  durationMs: r.duration_ms,
  tags: r.tags ?? [],
  audio: json(r.audio),
  analysis: r.analysis ? json(r.analysis) : null,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at)
});
class SongRepository {
  constructor(db) {
    this.db = db;
  }
  async list() {
    const rows = await this.db.query("SELECT * FROM songs WHERE owner_id = $1 ORDER BY created_at DESC", [LOCAL_USER]);
    return rows.map(toSong);
  }
  async get(id) {
    const [row] = await this.db.query("SELECT * FROM songs WHERE id = $1", [id]);
    return row ? toSong(row) : null;
  }
  async findBySha(sha256) {
    const [row] = await this.db.query(`SELECT * FROM songs WHERE audio->>'sha256' = $1`, [sha256]);
    return row ? toSong(row) : null;
  }
  async insert(song) {
    const [row] = await this.db.query(
      `INSERT INTO songs (id, owner_id, title, artist, duration_ms, tags, audio, analysis)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb) RETURNING *`,
      [
        song.id,
        LOCAL_USER,
        song.title,
        song.artist,
        song.durationMs,
        song.tags,
        JSON.stringify(song.audio),
        song.analysis ? JSON.stringify(song.analysis) : null
      ]
    );
    return toSong(row);
  }
  async updateMetadata(id, patch) {
    const [row] = await this.db.query(
      `UPDATE songs SET title = COALESCE($2, title), artist = CASE WHEN $3::boolean THEN $4 ELSE artist END,
              tags = COALESCE($5, tags), updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, patch.title ?? null, patch.artist !== void 0, patch.artist ?? null, patch.tags ?? null]
    );
    return row ? toSong(row) : null;
  }
  async updateAnalysis(id, analysis, durationMs) {
    const [row] = await this.db.query(
      `UPDATE songs SET analysis = $2::jsonb, duration_ms = $3, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, JSON.stringify(analysis), Math.round(durationMs)]
    );
    return row ? toSong(row) : null;
  }
  async delete(id) {
    await this.db.query("DELETE FROM songs WHERE id = $1", [id]);
  }
}
const SUPPORTED_AUDIO = ["mp3", "wav", "ogg", "flac", "m4a"];
const MAX_AUDIO_BYTES = 200 * 1024 * 1024;
class AudioStorage {
  dir;
  constructor(rootDir) {
    this.dir = node_path.join(rootDir, "audio");
  }
  async store(filePath) {
    const format = node_path.extname(filePath).slice(1).toLowerCase();
    if (!SUPPORTED_AUDIO.includes(format)) {
      throw new Error(`Formato no soportado: .${format}. Usa ${SUPPORTED_AUDIO.join(", ")}.`);
    }
    const info = await promises.stat(filePath);
    if (info.size > MAX_AUDIO_BYTES) throw new Error("El archivo supera los 200 MB");
    const bytes = await promises.readFile(filePath);
    const sha256 = node_crypto.createHash("sha256").update(bytes).digest("hex");
    const fileKey = `${sha256}.${format}`;
    await promises.mkdir(this.dir, { recursive: true });
    await promises.copyFile(filePath, node_path.join(this.dir, fileKey));
    return { fileKey, format, sha256, originalName: node_path.basename(filePath), sizeBytes: info.size };
  }
  async read(fileKey) {
    return promises.readFile(node_path.join(this.dir, node_path.basename(fileKey)));
  }
  async remove(fileKey) {
    await promises.rm(node_path.join(this.dir, node_path.basename(fileKey)), { force: true });
  }
}
const EPS = 1e-6;
class BeatGrid {
  segments;
  constructor(timingPoints, offsetMs = 0) {
    const points = [...timingPoints].sort((a, b) => a.timeMs - b.timeMs);
    if (points.length === 0) throw new Error("Se necesita al menos un timing point");
    this.segments = [];
    let barOffset = 0;
    points.forEach((tp, i) => {
      const startMs = tp.timeMs + offsetMs;
      const endMs = i + 1 < points.length ? points[i + 1].timeMs + offsetMs : Number.POSITIVE_INFINITY;
      const intervalMs = 6e4 / tp.bpm;
      this.segments.push({ startMs, endMs, intervalMs, beatsPerBar: tp.beatsPerBar, barOffset });
      if (Number.isFinite(endMs)) {
        const beats = Math.ceil((endMs - startMs) / intervalMs - EPS);
        barOffset += Math.ceil(beats / tp.beatsPerBar);
      }
    });
  }
  get startMs() {
    return this.segments[0].startMs;
  }
  /** Pulsos (y subdivisiones) en el rango [fromMs, toMs). */
  beatsBetween(fromMs, toMs, subdivision = 1) {
    const out = [];
    for (const seg of this.segments) {
      const lo = Math.max(fromMs, seg.startMs);
      const hi = Math.min(toMs, seg.endMs);
      if (lo >= hi) continue;
      const step = seg.intervalMs / subdivision;
      let k = Math.max(0, Math.ceil((lo - seg.startMs) / step - EPS));
      for (; ; ) {
        const t = seg.startMs + k * step;
        if (t >= hi - EPS) break;
        const beatIdx = Math.floor(k / subdivision);
        out.push({
          timeMs: t,
          bar: seg.barOffset + Math.floor(beatIdx / seg.beatsPerBar),
          beatInBar: beatIdx % seg.beatsPerBar + 1,
          sub: k % subdivision
        });
        k++;
      }
    }
    return out;
  }
  segmentAt(ms) {
    for (let i = this.segments.length - 1; i >= 0; i--) {
      if (ms >= this.segments[i].startMs - EPS) return this.segments[i];
    }
    return this.segments[0];
  }
  intervalAt(ms) {
    return this.segmentAt(ms).intervalMs;
  }
  beatsPerBarAt(ms) {
    return this.segmentAt(ms).beatsPerBar;
  }
  /** Último pulso en o antes de `ms` (el primero si `ms` es anterior al inicio). */
  beatAt(ms) {
    const seg = this.segmentAt(ms);
    const k = Math.max(0, Math.floor((ms - seg.startMs) / seg.intervalMs + EPS));
    return {
      timeMs: seg.startMs + k * seg.intervalMs,
      bar: seg.barOffset + Math.floor(k / seg.beatsPerBar),
      beatInBar: k % seg.beatsPerBar + 1,
      sub: 0
    };
  }
  /**
   * Tiempo al avanzar (n > 0) o retroceder (n < 0) n pulsos desde `ms` (flechas del editor).
   * Usa una tolerancia de 1 ms: un cabezal que está sobre un pulso puede quedar unas
   * milmillonésimas por debajo por redondeo, y sin tolerancia no avanzaría.
   */
  step(ms, n) {
    const TOL = 1;
    const beat = this.beatAt(ms + TOL);
    const interval = this.intervalAt(ms + TOL);
    if (beat.timeMs > ms + TOL) return n > 0 ? beat.timeMs : ms + interval * n;
    if (n > 0) return beat.timeMs + interval * n;
    return ms - beat.timeMs > TOL ? beat.timeMs : beat.timeMs + interval * n;
  }
  /** Ajusta un tiempo al pulso o subdivisión más cercana. */
  snap(ms, subdivision = 1) {
    const seg = this.segmentAt(ms);
    const step = seg.intervalMs / subdivision;
    const k = Math.max(0, Math.round((ms - seg.startMs) / step));
    const t = seg.startMs + k * step;
    return Math.round(Math.min(t, seg.endMs));
  }
}
const SCHEMA_VERSION = 1;
const MARKER_TYPES = [
  { type: "intro", label: "Intro", color: "#8c8c9c" },
  { type: "estrofa", label: "Estrofa", color: "#5b8def" },
  { type: "precoro", label: "Pre-coro", color: "#b07cf0" },
  { type: "coro", label: "Coro", color: "#ff5d8f" },
  { type: "puente", label: "Puente", color: "#f5a524" },
  { type: "solo", label: "Solo", color: "#2dd4bf" },
  { type: "outro", label: "Outro", color: "#8c8c9c" },
  { type: "personalizado", label: "Personalizado", color: "#a3e635" }
];
const laneOf = (type) => type === "solo" ? "solos" : "secciones";
const CLICK_SOUNDS = [
  { sound: "electronico", label: "Electrónico" },
  { sound: "suave", label: "Beep suave" },
  { sound: "madera", label: "Bloque de madera" },
  { sound: "cencerro", label: "Cencerro" },
  { sound: "baqueta", label: "Baqueta (aro)" },
  { sound: "campana", label: "Campana" }
];
const MAX_METRONOME_VOLUME = 3;
const LEAD_IN_MS = 5e3;
const MIN_BPM = 20;
const MAX_BPM = 500;
const clampBpm = (bpm) => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm * 100) / 100));
const roundMs = (ms) => Math.round(ms);
class Beatmap {
  constructor(data) {
    this.data = data;
  }
  static fromData(data) {
    return new Beatmap(structuredClone(data));
  }
  static createDefault(songId, name, analysis) {
    const songStartMs = roundMs(Math.max(0, analysis?.firstBeatMs ?? 0));
    const bpm = clampBpm(analysis?.bpm ?? 120);
    return new Beatmap({
      id: newId("bm"),
      schemaVersion: SCHEMA_VERSION,
      songId,
      name,
      timing: { leadInMs: LEAD_IN_MS, songStartMs, offsetMs: 0, bpmSource: analysis ? "auto" : "manual" },
      timingPoints: [{ timeMs: songStartMs, bpm, beatsPerBar: 4 }],
      metronome: { enabled: true, volume: 0.7, subdivision: 1, sound: "electronico" },
      markers: []
    });
  }
  get id() {
    return this.data.id;
  }
  get songId() {
    return this.data.songId;
  }
  get name() {
    return this.data.name;
  }
  get timing() {
    return this.data.timing;
  }
  get timingPoints() {
    return this.data.timingPoints;
  }
  get metronome() {
    return this.data.metronome;
  }
  get markers() {
    return this.data.markers;
  }
  /** BPM del primer tramo (el que se muestra en la barra). */
  get bpm() {
    return this.data.timingPoints[0].bpm;
  }
  get beatsPerBar() {
    return this.data.timingPoints[0].beatsPerBar;
  }
  /** Modo de conteo del bot: "1-2-3" (3/4) o "1-2-3-4" (4/4). */
  get countMode() {
    return Array.from({ length: this.beatsPerBar }, (_, i) => i + 1).join("-");
  }
  marker(id) {
    return this.data.markers.find((m) => m.id === id);
  }
  beatGrid() {
    return new BeatGrid(this.data.timingPoints, this.data.timing.offsetMs);
  }
  toData() {
    return structuredClone(this.data);
  }
  with(patch) {
    return new Beatmap({ ...this.data, ...patch });
  }
  rename(name) {
    return this.with({ name });
  }
  setBpm(bpm) {
    const timingPoints = this.data.timingPoints.map((tp, i) => i === 0 ? { ...tp, bpm: clampBpm(bpm) } : tp);
    return this.with({ timingPoints, timing: { ...this.data.timing, bpmSource: "manual" } });
  }
  setBeatsPerBar(beatsPerBar) {
    const n = Math.min(12, Math.max(1, Math.round(beatsPerBar)));
    const timingPoints = this.data.timingPoints.map((tp, i) => i === 0 ? { ...tp, beatsPerBar: n } : tp);
    return this.with({ timingPoints });
  }
  /** Mueve el inicio de la canción; el primer timing point se mueve con él. */
  setSongStart(ms) {
    const songStartMs = roundMs(Math.max(0, ms));
    const [first, ...rest] = this.data.timingPoints;
    const later = rest.filter((tp) => tp.timeMs > songStartMs);
    return this.with({
      timing: { ...this.data.timing, songStartMs },
      timingPoints: [{ ...first, timeMs: songStartMs }, ...later]
    });
  }
  setOffset(ms) {
    return this.with({ timing: { ...this.data.timing, offsetMs: roundMs(Math.max(-500, Math.min(500, ms))) } });
  }
  setMetronome(patch) {
    const next = { ...this.data.metronome, ...patch };
    next.volume = Math.max(0, Math.min(MAX_METRONOME_VOLUME, Number.isFinite(next.volume) ? next.volume : 0.7));
    return this.with({ metronome: next });
  }
  /** Cambio de tempo a mitad de canción (RF-10). Reemplaza uno existente en el mismo instante. */
  addTempoChange(timeMs, bpm, beatsPerBar) {
    const t = roundMs(timeMs);
    if (t <= this.data.timing.songStartMs) return this.setBpm(bpm);
    const prev = this.beatGrid().beatsPerBarAt(t);
    const points = this.data.timingPoints.filter((tp) => tp.timeMs !== t);
    points.push({ timeMs: t, bpm: clampBpm(bpm), beatsPerBar: beatsPerBar ?? prev });
    points.sort((a, b) => a.timeMs - b.timeMs);
    return this.with({ timingPoints: points });
  }
  removeTempoChange(timeMs) {
    const [first, ...rest] = this.data.timingPoints;
    return this.with({ timingPoints: [first, ...rest.filter((tp) => tp.timeMs !== timeMs)] });
  }
  addMarker(marker) {
    const m = {
      ...marker,
      id: marker.id ?? newId("mk"),
      startMs: roundMs(marker.startMs),
      endMs: roundMs(Math.max(marker.startMs, marker.endMs))
    };
    const markers = [...this.data.markers, m].sort((a, b) => a.startMs - b.startMs);
    return this.with({ markers });
  }
  updateMarker(id, patch) {
    const markers = this.data.markers.map((m) => {
      if (m.id !== id) return m;
      const next = { ...m, ...patch };
      next.startMs = roundMs(Math.max(0, next.startMs));
      next.endMs = roundMs(Math.max(next.startMs, next.endMs));
      if (next.type !== "solo") delete next.instrument;
      return next;
    }).sort((a, b) => a.startMs - b.startMs);
    return this.with({ markers });
  }
  removeMarker(id) {
    return this.with({ markers: this.data.markers.filter((m) => m.id !== id) });
  }
}
const MAX_MARKERS = 5e3;
const VALID_TYPES = new Set(MARKER_TYPES.map((t) => t.type));
const VALID_SOUNDS = new Set(CLICK_SOUNDS.map((c) => c.sound));
class BeatmapValidator {
  constructor(instrumentKeys) {
    this.instrumentKeys = instrumentKeys;
  }
  validate(data, durationMs) {
    const errors = [];
    const add = (path, message) => errors.push({ path, message });
    const limit = durationMs > 0 ? durationMs : Number.POSITIVE_INFINITY;
    if (!data.name?.trim()) add("name", "El beatmap necesita un nombre");
    const { timing } = data;
    if (timing.songStartMs < 0) add("timing.songStartMs", "El inicio no puede ser negativo");
    if (timing.songStartMs > limit) add("timing.songStartMs", "El inicio está después del final de la canción");
    if (data.timingPoints.length === 0) add("timingPoints", "Debe haber al menos un timing point");
    data.timingPoints.forEach((tp, i) => {
      if (tp.bpm < MIN_BPM || tp.bpm > MAX_BPM) add(`timingPoints[${i}].bpm`, `El BPM debe estar entre ${MIN_BPM} y ${MAX_BPM}`);
      if (tp.beatsPerBar < 1 || tp.beatsPerBar > 12) add(`timingPoints[${i}].beatsPerBar`, "El compás debe tener entre 1 y 12 tiempos");
      if (tp.timeMs > limit) add(`timingPoints[${i}].timeMs`, "Cambio de tempo fuera de la canción");
    });
    if (data.timingPoints[0] && data.timingPoints[0].timeMs !== timing.songStartMs) {
      add("timingPoints[0].timeMs", "El primer timing point debe coincidir con el inicio");
    }
    const { volume, sound } = data.metronome;
    if (!(volume >= 0 && volume <= MAX_METRONOME_VOLUME)) add("metronome.volume", `El volumen del metrónomo debe estar entre 0 % y ${MAX_METRONOME_VOLUME * 100} %`);
    if (sound !== void 0 && !VALID_SOUNDS.has(sound)) add("metronome.sound", `Sonido de metrónomo desconocido: ${sound}`);
    if (data.markers.length > MAX_MARKERS) add("markers", `Máximo ${MAX_MARKERS} marcadores por beatmap`);
    data.markers.forEach((m, i) => {
      const p = `markers[${i}]`;
      if (!VALID_TYPES.has(m.type)) add(`${p}.type`, `Tipo de marcador desconocido: ${m.type}`);
      if (m.startMs < 0) add(`${p}.startMs`, "Un marcador no puede empezar antes de 0");
      if (m.endMs < m.startMs) add(`${p}.endMs`, "El final es anterior al inicio");
      if (m.endMs > limit) add(`${p}.endMs`, `"${m.label}" termina después del final de la canción`);
      if (m.type === "solo" && !m.instrument) add(`${p}.instrument`, `El solo "${m.label}" necesita un instrumento`);
      if (m.instrument && !this.instrumentKeys.has(m.instrument)) add(`${p}.instrument`, `Instrumento desconocido: ${m.instrument}`);
    });
    for (const lane of ["secciones", "solos"]) {
      const inLane = data.markers.filter((m) => laneOf(m.type) === lane).sort((a, b) => a.startMs - b.startMs);
      for (let i = 1; i < inLane.length; i++) {
        if (inLane[i].startMs < inLane[i - 1].endMs) {
          add("markers", `"${inLane[i - 1].label}" y "${inLane[i].label}" se superponen en el carril de ${lane}`);
        }
      }
    }
    return errors;
  }
}
class BeatmapService {
  constructor(beatmaps, versions, songs, instruments) {
    this.beatmaps = beatmaps;
    this.versions = versions;
    this.songs = songs;
    this.instruments = instruments;
  }
  listBySong(songId) {
    return this.beatmaps.listBySong(songId);
  }
  async get(id) {
    const data = await this.beatmaps.get(id);
    if (!data) throw new Error("Beatmap no encontrado");
    return data;
  }
  /** Crea un beatmap con el BPM y el inicio que detectó el análisis. */
  async create(songId, name) {
    const song = await this.songs.get(songId);
    if (!song) throw new Error("Canción no encontrada");
    const beatmap = Beatmap.createDefault(songId, name.trim() || "Nuevo beatmap", song.analysis);
    return this.beatmaps.insert(beatmap.toData());
  }
  async save(data) {
    const song = await this.songs.get(data.songId);
    if (!song) throw new Error("Canción no encontrada");
    const keys = new Set((await this.instruments.list()).map((i) => i.key));
    const errors = new BeatmapValidator(keys).validate(data, song.durationMs);
    if (errors.length > 0) return { ok: false, errors };
    const saved = await this.beatmaps.update(data);
    if (!saved) throw new Error("Beatmap no encontrado");
    return { ok: true, beatmap: saved };
  }
  async delete(id) {
    await this.beatmaps.delete(id);
  }
  async saveVersion(id, note) {
    const current = await this.get(id);
    return this.versions.create(id, note.trim(), current);
  }
  listVersions(id) {
    return this.versions.list(id);
  }
  /** Vuelve a una versión anterior. Antes guarda el estado actual como versión, para no perderlo. */
  async restoreVersion(versionId) {
    const snapshot = await this.versions.getSnapshot(versionId);
    if (!snapshot) throw new Error("Versión no encontrada");
    await this.saveVersion(snapshot.id, "Antes de restaurar");
    const restored = await this.beatmaps.update(snapshot);
    if (!restored) throw new Error("Beatmap no encontrado");
    return restored;
  }
  async exportJson(id) {
    const data = await this.get(id);
    const song = await this.songs.get(data.songId);
    return JSON.stringify(
      { format: "beatmaps-para-covers", song: song && { title: song.title, artist: song.artist, sha256: song.audio.sha256, durationMs: song.durationMs }, beatmap: data },
      null,
      2
    );
  }
}
function parseFileName(fileName) {
  const stem = node_path.basename(fileName, node_path.extname(fileName)).replace(/_/g, " ").trim();
  const parts = stem.split(/\s+-\s+/);
  if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(" - ").trim() };
  return { artist: null, title: stem };
}
class SongService {
  constructor(songs, storage) {
    this.songs = songs;
    this.storage = storage;
  }
  list() {
    return this.songs.list();
  }
  async importFile(filePath) {
    const stored = await this.storage.store(filePath);
    const existing = await this.songs.findBySha(stored.sha256);
    if (existing) return { song: existing, duplicate: true };
    const { title, artist } = parseFileName(stored.originalName);
    const song = await this.songs.insert({
      id: newId("song"),
      title,
      artist,
      durationMs: 0,
      tags: [],
      audio: stored,
      analysis: null
    });
    return { song, duplicate: false };
  }
  async readAudio(songId) {
    const song = await this.require(songId);
    return this.storage.read(song.audio.fileKey);
  }
  async updateAnalysis(songId, result, durationMs) {
    const updated = await this.songs.updateAnalysis(
      songId,
      { ...result, status: "done", analyzedAt: (/* @__PURE__ */ new Date()).toISOString() },
      durationMs
    );
    if (!updated) throw new Error("Canción no encontrada");
    return updated;
  }
  async update(songId, patch) {
    if (patch.title !== void 0 && !patch.title.trim()) throw new Error("El título no puede estar vacío");
    const updated = await this.songs.updateMetadata(songId, patch);
    if (!updated) throw new Error("Canción no encontrada");
    return updated;
  }
  async delete(songId) {
    const song = await this.require(songId);
    await this.songs.delete(songId);
    await this.storage.remove(song.audio.fileKey);
  }
  async require(songId) {
    const song = await this.songs.get(songId);
    if (!song) throw new Error("Canción no encontrada");
    return song;
  }
}
async function createServices(db, dataDir) {
  const songRepo = new SongRepository(db);
  const instruments = new InstrumentRepository(db);
  await instruments.upsertMany(DEFAULT_INSTRUMENTS);
  return {
    db,
    instruments,
    songs: new SongService(songRepo, new AudioStorage(dataDir)),
    beatmaps: new BeatmapService(new BeatmapRepository(db), new BeatmapVersionRepository(db), songRepo, instruments)
  };
}
const MIGRATIONS = [
  {
    version: 1,
    name: "esquema inicial",
    sql: `
      CREATE TABLE users (
        id           TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE songs (
        id          TEXT PRIMARY KEY,
        owner_id    TEXT NOT NULL REFERENCES users(id),
        title       TEXT NOT NULL,
        artist      TEXT,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        tags        TEXT[] NOT NULL DEFAULT '{}',
        audio       JSONB NOT NULL,
        analysis    JSONB,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX songs_audio_sha256 ON songs ((audio->>'sha256'));
      CREATE INDEX songs_owner_created ON songs (owner_id, created_at DESC);

      CREATE TABLE beatmaps (
        id             TEXT PRIMARY KEY,
        song_id        TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
        owner_id       TEXT NOT NULL REFERENCES users(id),
        name           TEXT NOT NULL,
        schema_version INTEGER NOT NULL,
        data           JSONB NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX beatmaps_song ON beatmaps (song_id, owner_id);
      CREATE INDEX beatmaps_data_gin ON beatmaps USING GIN (data jsonb_path_ops);

      CREATE TABLE beatmap_versions (
        id             TEXT PRIMARY KEY,
        beatmap_id     TEXT NOT NULL REFERENCES beatmaps(id) ON DELETE CASCADE,
        version_number INTEGER NOT NULL,
        note           TEXT NOT NULL DEFAULT '',
        snapshot       JSONB NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (beatmap_id, version_number)
      );

      CREATE TABLE instruments (
        key    TEXT PRIMARY KEY,
        name   TEXT NOT NULL,
        family TEXT NOT NULL,
        origin TEXT NOT NULL,
        color  TEXT NOT NULL
      );

      INSERT INTO users (id, display_name) VALUES ('local', 'Usuario local');
    `
  }
];
class Migrator {
  constructor(db) {
    this.db = db;
  }
  async migrate() {
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    INTEGER PRIMARY KEY,
        name       TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
    const done = new Set(
      (await this.db.query("SELECT version FROM schema_migrations")).map((r) => r.version)
    );
    const applied = [];
    for (const m of MIGRATIONS) {
      if (done.has(m.version)) continue;
      await this.db.transaction(async (tx) => {
        await tx.exec(m.sql);
        await tx.query("INSERT INTO schema_migrations (version, name) VALUES ($1, $2)", [m.version, m.name]);
      });
      applied.push(m.version);
    }
    return applied;
  }
}
class PgliteDatabase {
  constructor(db) {
    this.db = db;
  }
  kind = "pglite";
  /** `dataDir` undefined = base en memoria (pruebas). */
  static async open(dataDir) {
    const { PGlite } = await import("@electric-sql/pglite");
    const db = new PGlite(dataDir);
    await db.waitReady;
    return new PgliteDatabase(db);
  }
  async query(sql, params = []) {
    const res = await this.db.query(sql, params);
    return res.rows;
  }
  async exec(sql) {
    await this.db.exec(sql);
  }
  async transaction(fn) {
    return this.db.transaction(
      async (tx) => fn({
        query: async (sql, params = []) => (await tx.query(sql, params)).rows,
        exec: async (sql) => {
          await tx.exec(sql);
        }
      })
    );
  }
  async close() {
    await this.db.close();
  }
}
class PgServerDatabase {
  constructor(pool) {
    this.pool = pool;
  }
  kind = "postgres";
  static async open(connectionString) {
    const pool = new pg.Pool({ connectionString, max: 5 });
    await pool.query("SELECT 1");
    return new PgServerDatabase(pool);
  }
  async query(sql, params = []) {
    const res = await this.pool.query(sql, params);
    return res.rows;
  }
  async exec(sql) {
    await this.pool.query(sql);
  }
  async transaction(fn) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn({
        query: async (sql, params = []) => (await client.query(sql, params)).rows,
        exec: async (sql) => {
          await client.query(sql);
        }
      });
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }
  async close() {
    await this.pool.end();
  }
}
async function createDatabase(dataDir, databaseUrl = process.env.DATABASE_URL) {
  const db = databaseUrl ? await PgServerDatabase.open(databaseUrl) : await PgliteDatabase.open(dataDir ? node_path.join(dataDir, "pgdata") : void 0);
  await new Migrator(db).migrate();
  return db;
}
const channel = (name) => `api:${name}`;
function registerIpc(s, dataDir) {
  const window = () => electron.BrowserWindow.getFocusedWindow() ?? electron.BrowserWindow.getAllWindows()[0];
  const handlers = {
    appInfo: async () => ({ version: electron.app.getVersion(), database: s.db.kind, dataDir }),
    listSongs: () => s.songs.list(),
    importSong: async () => {
      const res = await electron.dialog.showOpenDialog(window(), {
        title: "Importar canción",
        properties: ["openFile"],
        filters: [{ name: "Audio", extensions: SUPPORTED_AUDIO }]
      });
      if (res.canceled || res.filePaths.length === 0) return null;
      return s.songs.importFile(res.filePaths[0]);
    },
    readSongAudio: async (songId) => new Uint8Array(await s.songs.readAudio(songId)),
    updateSongAnalysis: (songId, analysis, durationMs) => s.songs.updateAnalysis(songId, analysis, durationMs),
    updateSong: (songId, patch) => s.songs.update(songId, patch),
    deleteSong: (songId) => s.songs.delete(songId),
    listBeatmaps: (songId) => s.beatmaps.listBySong(songId),
    createBeatmap: (songId, name) => s.beatmaps.create(songId, name),
    getBeatmap: (id) => s.beatmaps.get(id),
    saveBeatmap: (data) => s.beatmaps.save(data),
    deleteBeatmap: (id) => s.beatmaps.delete(id),
    saveVersion: (id, note) => s.beatmaps.saveVersion(id, note),
    listVersions: (id) => s.beatmaps.listVersions(id),
    restoreVersion: (versionId) => s.beatmaps.restoreVersion(versionId),
    exportBeatmap: async (id) => {
      const json2 = await s.beatmaps.exportJson(id);
      const data = await s.beatmaps.get(id);
      const res = await electron.dialog.showSaveDialog(window(), {
        title: "Exportar beatmap",
        defaultPath: `${data.name.replace(/[\\/:*?"<>|]/g, "_")}.beatmap.json`,
        filters: [{ name: "Beatmap JSON", extensions: ["json"] }]
      });
      if (res.canceled || !res.filePath) return null;
      await promises.writeFile(res.filePath, json2, "utf8");
      return res.filePath;
    },
    listInstruments: () => s.instruments.list()
  };
  for (const [name, fn] of Object.entries(handlers)) {
    electron.ipcMain.handle(
      channel(name),
      (_event, ...args) => fn(...args)
    );
  }
}
if (process.env.BEATMAPS_DATA_DIR) electron.app.setPath("userData", process.env.BEATMAPS_DATA_DIR);
let services = null;
function createWindow() {
  const win = new electron.BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1e3,
    minHeight: 640,
    title: "Beatmaps para Covers",
    backgroundColor: "#15131f",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: node_path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void electron.shell.openExternal(url);
    return { action: "deny" };
  });
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(node_path.join(__dirname, "../renderer/index.html"));
}
electron.app.whenReady().then(async () => {
  const dataDir = electron.app.getPath("userData");
  try {
    const db = await createDatabase(dataDir);
    services = await createServices(db, dataDir);
    registerIpc(services, dataDir);
  } catch (err) {
    electron.dialog.showErrorBox("No se pudo abrir la base de datos", err instanceof Error ? err.message : String(err));
    electron.app.quit();
    return;
  }
  createWindow();
  electron.app.on("activate", () => {
    if (electron.BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
electron.app.on("window-all-closed", async () => {
  await services?.db.close();
  services = null;
  electron.app.quit();
});
