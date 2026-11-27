import { describe, expect, it } from 'vitest'
import { Beatmap } from '@shared/domain/Beatmap'
import { cmd, CommandHistory } from '@shared/editor/commands'

describe('CommandHistory', () => {
  const start = () => Beatmap.createDefault('s', 'B', null)

  it('deshace y rehace', () => {
    const h = new CommandHistory()
    let b = start()
    b = h.run(cmd.setBpm(90), b)
    b = h.run(cmd.addMarker({ id: 'mk_1', type: 'coro', startMs: 0, endMs: 1000, label: 'Coro', announce: true }), b)
    expect(b.markers).toHaveLength(1)
    b = h.undo(b)!
    expect(b.markers).toHaveLength(0)
    b = h.undo(b)!
    expect(b.bpm).toBe(120)
    expect(h.canUndo).toBe(false)
    b = h.redo(b)!
    b = h.redo(b)!
    expect(b.bpm).toBe(90)
    expect(b.markers).toHaveLength(1)
  })

  it('fusiona los pasos de un arrastre en una sola acción', () => {
    const h = new CommandHistory()
    let b = h.run(cmd.addMarker({ id: 'mk_1', type: 'coro', startMs: 0, endMs: 1000, label: 'Coro', announce: true }), start())
    for (const t of [100, 200, 300]) b = h.run(cmd.updateMarker('mk_1', { startMs: t, endMs: t + 1000 }, 'drag-1'), b)
    expect(b.marker('mk_1')?.startMs).toBe(300)
    b = h.undo(b)!
    expect(b.marker('mk_1')?.startMs).toBe(0)
    b = h.redo(b)!
    expect(b.marker('mk_1')?.startMs).toBe(300)
  })

  it('una acción nueva borra lo que se podía rehacer y respeta el límite', () => {
    const h = new CommandHistory(3)
    let b = start()
    for (const bpm of [60, 70, 80, 90]) b = h.run(cmd.setBpm(bpm), b)
    b = h.undo(b)!
    b = h.run(cmd.setBpm(100), b)
    expect(h.canRedo).toBe(false)
    let undos = 0
    while (h.canUndo) {
      b = h.undo(b)!
      undos++
    }
    expect(undos).toBe(3)
  })
})
