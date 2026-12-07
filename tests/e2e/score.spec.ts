import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { encodeWav, synthClicks } from '../helpers/synth'

const SHOTS = 'test-results/screens'

async function launch(dataDir: string): Promise<{ app: ElectronApplication; win: Page }> {
  const app = await electron.launch({ args: ['.'], env: { ...process.env, BEATMAPS_DATA_DIR: dataDir } })
  const win = await app.firstWindow()
  await win.setViewportSize({ width: 1440, height: 980 })
  return { app, win }
}

// Geometría del lienzo de la partitura (ver ScoreRenderer): regla de 26 px, pentagrama centrado en y=149,
// líneas cada 12 px (medio espacio = 6 px).
const STAFF_BOTTOM = 173 // 1.ª línea en clave de sol
const yPos = (pos: number) => STAFF_BOTTOM - pos * 6
// Canción a 100 BPM con inicio en 2,0 s y zoom de 120 px/s: el pulso n está en x = (2 + 0,6·n)·120 + 7.
const xBeat = (beat: number) => Math.round((2.0 + 0.6 * beat) * 120 + 7)

test('partitura: interruptor, instrumentos, notas, sonido y guardado', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'bpc-score-e2e-'))
  const { samples, sampleRate } = synthClicks({ bpm: 100, startMs: 2000, durationS: 40, accentEvery: 4 })
  const wav = join(dataDir, 'Banda - Partitura.wav')
  await writeFile(wav, encodeWav(samples, sampleRate))

  let { app, win } = await launch(dataDir)
  try {
    await app.evaluate(({ dialog }, p) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as typeof dialog.showOpenDialog
    }, wav)
    await win.getByTestId('import').first().click()
    await win.getByTestId('open-beatmap').click({ timeout: 30000 })
    await expect(win.getByTestId('editor')).toBeVisible({ timeout: 30000 })
    // Ajustar el BPM exacto para que las coordenadas de la prueba sean estables
    await win.getByTestId('bpm-input').fill('100')
    await win.getByTestId('bpm-input').press('Enter')
    await expect(win.getByTestId('bpm-chip')).toContainText('100 BPM')

    // Interruptor: la línea de tiempo pasa a ser la partitura y el panel inferior la paleta
    await win.getByTestId('mode-score').click()
    await expect(win.getByTestId('score-canvas')).toBeVisible()
    await expect(win.getByTestId('notes-panel')).toBeVisible()
    await expect(win.getByTestId('timeline')).toHaveCount(0)

    // --- Guitarra: clic en el pentagrama y escritura con el teclado
    await win.getByTestId('inst-guitarra').click()
    await expect(win.getByTestId('track-tabs')).toContainText('Guitarra acústica')
    const canvas = win.getByTestId('score-canvas')
    await canvas.click({ position: { x: xBeat(0), y: yPos(4) } }) // 3.ª línea en clave de sol octavada = Si3 real
    await expect(win.getByTestId('selected-note-name')).toHaveText('Si3')
    await canvas.click({ position: { x: xBeat(1), y: yPos(2) } })
    await expect(win.getByTestId('selected-note-name')).toHaveText('Sol3')
    // Teclado: corcheas (tecla 4) desde el pulso 2, notas Do Re Mi (octava más cercana a Sol3 → Do4)
    await canvas.click({ position: { x: xBeat(2), y: 12 } }) // regla: mueve el cabezal
    await win.keyboard.press('4')
    await win.keyboard.press('c')
    await win.keyboard.press('d')
    await win.keyboard.press('e')
    await expect(win.getByTestId('selected-note-name')).toHaveText('Mi4')
    await win.keyboard.press('ArrowUp') // sube un semitono
    await expect(win.getByTestId('selected-note-name')).toHaveText('Fa4')
    await win.keyboard.press('0') // silencio
    await expect(win.getByTestId('track-tabs')).toContainText('6')
    await win.screenshot({ path: `${SHOTS}/10-partitura-guitarra.png` })

    // --- Batería: pentagrama de percusión
    await win.getByTestId('add-instrument').click()
    await win.getByTestId('inst-bateria').click()
    await win.getByTestId('value-q').click()
    await win.getByTestId('piece-bombo').click()
    await canvas.click({ position: { x: xBeat(0), y: yPos(1) } })
    await expect(win.getByTestId('selected-note-name')).toHaveText('Bombo')
    await canvas.click({ position: { x: xBeat(1), y: yPos(5) } })
    await expect(win.getByTestId('selected-note-name')).toHaveText('Caja / redoblante')
    await win.getByTestId('piece-hihat').click()
    for (const b of [0, 1, 2, 3]) await canvas.click({ position: { x: xBeat(b), y: yPos(9) } })
    await expect(win.getByTestId('selected-note-name')).toHaveText('Hi-hat cerrado')
    await win.screenshot({ path: `${SHOTS}/11-partitura-bateria.png` })

    // --- Bajo en tablatura: clic en una cuerda y traste con el teclado
    await win.getByTestId('add-instrument').click()
    await win.getByTestId('inst-bajo').click()
    await win.getByTestId('notation-select').selectOption('tab')
    // 4 cuerdas, separación 13 px, centradas: la 4.ª (Mi grave) es la de más abajo
    await canvas.click({ position: { x: xBeat(0), y: 149 - 8 + 1.5 * 13 } })
    await expect(win.getByTestId('selected-note-name')).toHaveText('Mi1 · cuerda 4, traste 0')
    await win.keyboard.press('5')
    await expect(win.getByTestId('selected-note-name')).toHaveText('La1 · cuerda 4, traste 5')
    await win.screenshot({ path: `${SHOTS}/12-partitura-tablatura.png` })

    // Reproducción en modo partitura (el sintetizador toca las notas)
    await canvas.click({ position: { x: xBeat(-1), y: 12 } })
    await win.getByTestId('play').click()
    await win.waitForTimeout(1600)
    await win.screenshot({ path: `${SHOTS}/13-partitura-reproduciendo.png` })
    await win.getByTestId('play').click()

    await expect(win.getByTestId('save-state')).toHaveText('Guardado', { timeout: 10000 })

    // Volver a la línea de tiempo con la tecla V
    await win.keyboard.press('v')
    await expect(win.getByTestId('timeline')).toBeVisible()
  } finally {
    await app.close()
  }

  // Al reabrir, la partitura sigue en la base de datos
  ;({ app, win } = await launch(dataDir))
  try {
    await win.getByTestId('open-beatmap').click({ timeout: 30000 })
    await expect(win.getByTestId('editor')).toBeVisible({ timeout: 30000 })
    await win.getByTestId('mode-score').click()
    const tabs = win.getByTestId('track-tabs')
    await expect(tabs.locator('button')).toHaveCount(3)
    await expect(tabs).toContainText('Guitarra acústica')
    await expect(tabs).toContainText('Batería')
    await expect(tabs).toContainText('Bajo eléctrico')
    await expect(tabs.locator('button').nth(0)).toContainText('6')
    await expect(tabs.locator('button').nth(1)).toContainText('6')
  } finally {
    await app.close()
    await rm(dataDir, { recursive: true, force: true })
  }
})
