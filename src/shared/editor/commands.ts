import type { Beatmap } from '../domain/Beatmap'
import type { Marker, MetronomeSettings } from '../domain/types'
import type { ScoreData } from '../score/types'

/** Una acción de edición que se puede deshacer. */
export interface Command {
  readonly label: string
  /** Comandos con el mismo grupo se fusionan (p. ej. todos los pasos de un arrastre). */
  readonly group?: string
  execute(b: Beatmap): Beatmap
  undo(b: Beatmap): Beatmap
  absorb(next: Command): void
}

/**
 * Implementación con memento: como Beatmap es inmutable, guardar el estado anterior
 * es tan barato como guardar una referencia.
 */
export class BeatmapCommand implements Command {
  private before: Beatmap | null = null

  constructor(
    readonly label: string,
    private apply: (b: Beatmap) => Beatmap,
    readonly group?: string
  ) {}

  execute(b: Beatmap): Beatmap {
    this.before = b
    return this.apply(b)
  }

  undo(b: Beatmap): Beatmap {
    return this.before ?? b
  }

  absorb(next: Command): void {
    if (next instanceof BeatmapCommand) this.apply = next.apply
  }
}

export class CommandHistory {
  private undoStack: Command[] = []
  private redoStack: Command[] = []

  constructor(private readonly limit = 100) {}

  run(cmd: Command, b: Beatmap): Beatmap {
    const next = cmd.execute(b)
    const last = this.undoStack[this.undoStack.length - 1]
    if (last && cmd.group && last.group === cmd.group) {
      last.absorb(cmd)
    } else {
      this.undoStack.push(cmd)
      if (this.undoStack.length > this.limit) this.undoStack.shift()
    }
    this.redoStack = []
    return next
  }

  undo(b: Beatmap): Beatmap | null {
    const cmd = this.undoStack.pop()
    if (!cmd) return null
    this.redoStack.push(cmd)
    return cmd.undo(b)
  }

  redo(b: Beatmap): Beatmap | null {
    const cmd = this.redoStack.pop()
    if (!cmd) return null
    this.undoStack.push(cmd)
    return cmd.execute(b)
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0
  }

  get nextUndoLabel(): string | null {
    return this.undoStack[this.undoStack.length - 1]?.label ?? null
  }

  clear(): void {
    this.undoStack = []
    this.redoStack = []
  }
}

// Fábricas de comandos usadas por el editor.
export const cmd = {
  addMarker: (m: Omit<Marker, 'id'> & { id: string }) => new BeatmapCommand(`Agregar ${m.label}`, (b) => b.addMarker(m)),
  updateMarker: (id: string, patch: Partial<Omit<Marker, 'id'>>, group?: string) =>
    new BeatmapCommand('Editar marcador', (b) => b.updateMarker(id, patch), group),
  removeMarker: (id: string) => new BeatmapCommand('Borrar marcador', (b) => b.removeMarker(id)),
  setBpm: (bpm: number, group?: string) => new BeatmapCommand(`BPM ${bpm}`, (b) => b.setBpm(bpm), group),
  setBeatsPerBar: (n: number) => new BeatmapCommand(`Compás ${n}`, (b) => b.setBeatsPerBar(n)),
  setSongStart: (ms: number, group?: string) => new BeatmapCommand('Mover inicio', (b) => b.setSongStart(ms), group),
  setOffset: (ms: number, group?: string) => new BeatmapCommand('Offset', (b) => b.setOffset(ms), group),
  setMetronome: (patch: Partial<MetronomeSettings>, group?: string) =>
    new BeatmapCommand('Metrónomo', (b) => b.setMetronome(patch), group),
  addTempoChange: (ms: number, bpm: number) => new BeatmapCommand('Cambio de tempo', (b) => b.addTempoChange(ms, bpm)),
  removeTempoChange: (ms: number) => new BeatmapCommand('Quitar cambio de tempo', (b) => b.removeTempoChange(ms)),
  rename: (name: string, group?: string) => new BeatmapCommand('Renombrar', (b) => b.rename(name), group),
  /** Cualquier cambio de la partitura (ver score/Score.ts). Con `group`, los pasos de un arrastre se fusionan. */
  score: (label: string, fn: (s: ScoreData) => ScoreData, group?: string) =>
    new BeatmapCommand(label, (b) => b.updateScore(fn), group)
}
