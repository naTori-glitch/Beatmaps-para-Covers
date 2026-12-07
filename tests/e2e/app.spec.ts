import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { encodeWav, synthClicks } from '../helpers/synth'

const SHOTS = 'test-results/screens'

async function launch(dataDir: string): Promise<{ app: ElectronApplication; win: Page }> {
  const app = await electron.launch({ args: ['.'], env: { ...process.env, BEATMAPS_DATA_DIR: dataDir } })
  const win = await app.firstWindow()
  await win.setViewportSize({ width: 1440, height: 900 })
  return { app, win }
}

test('flujo completo: importar, detectar BPM, editar, cuenta regresiva y persistencia', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'bpc-e2e-'))
  // Canción sintética: 100 BPM, la música empieza en 2,0 s.
  const { samples, sampleRate } = synthClicks({ bpm: 100, startMs: 2000, durationS: 45, accentEvery: 4 })
  for (let i = Math.floor(2 * sampleRate); i < samples.length; i++) samples[i] += 0.12 * Math.sin((2 * Math.PI * 110 * i) / sampleRate) * (0.6 + 0.4 * Math.sin(i / sampleRate))
  const wav = join(dataDir, 'Grupo Andino - Cover de prueba.wav')
  await writeFile(wav, encodeWav(samples, sampleRate))

  let { app, win } = await launch(dataDir)
  try {
    await expect(win.getByText('Tu biblioteca está vacía')).toBeVisible()
    await win.screenshot({ path: `${SHOTS}/01-biblioteca-vacia.png` })

    // Importar (se reemplaza el diálogo del sistema por la ruta del archivo de prueba)
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
    }, wav)
    await win.getByTestId('import').first().click()
    await expect(win.getByTestId('song-title')).toHaveText('Cover de prueba', { timeout: 30000 })
    const bpm = Number(await win.getByTestId('song-bpm').textContent())
    expect(Math.abs(bpm - 100)).toBeLessThan(1)
    await expect(win.getByTestId('beatmap-list').locator('li')).toHaveCount(1)
    await win.screenshot({ path: `${SHOTS}/02-biblioteca.png` })

    // Editor
    await win.getByTestId('open-beatmap').click()
    await expect(win.getByTestId('editor')).toBeVisible({ timeout: 30000 })
    await expect(win.getByTestId('bpm-chip')).toContainText('BPM · 1-2-3-4')

    const press = async (key: string, times = 1) => {
      for (let i = 0; i < times; i++) await win.keyboard.press(key)
    }
    await win.getByTestId('timeline').click({ position: { x: 5, y: 10 } })
    await press('ArrowRight', 9) // inicio + 8 pulsos
    await press('c')
    await press('ArrowRight', 8)
    await press('s')
    await win.getByTestId('instrument-select').selectOption('charango')
    await win.getByTestId('timeline').click({ position: { x: 5, y: 10 } })
    await press('Escape')
    await press('ArrowRight', 26)
    await press('e')
    await press('Escape')
    await expect(win.getByTestId('marker-list').locator('li')).toHaveCount(3)
    await expect(win.getByTestId('marker-list')).toContainText('Solo de charango')

    // Botón "Agregar sección +": un Outro después de la estrofa
    await press('ArrowRight', 18)
    await win.getByTestId('add-section').click()
    await expect(win.getByTestId('add-section-menu').locator('button')).toHaveCount(8)
    await win.screenshot({ path: `${SHOTS}/03b-agregar-seccion.png` })
    await win.getByTestId('add-section-menu').getByRole('button', { name: 'Outro' }).click()
    await expect(win.getByTestId('add-section-menu')).toBeHidden()
    await expect(win.getByTestId('marker-list').locator('li')).toHaveCount(4)
    await expect(win.getByTestId('marker-list')).toContainText('Outro')
    await press('Escape')

    await win.getByTestId('count-select').selectOption('3')
    await expect(win.getByTestId('bpm-chip')).toContainText('1-2-3')
    await expect(win.getByTestId('save-state')).toHaveText('Guardado', { timeout: 10000 })
    await win.getByTestId('timeline').click({ position: { x: 600, y: 60 } })
    await win.screenshot({ path: `${SHOTS}/03-editor.png` })

    // Cuenta regresiva de 5 s
    await win.getByTestId('play-countdown').click()
    await expect(win.getByTestId('countdown')).toBeVisible()
    await win.waitForTimeout(1500)
    await win.screenshot({ path: `${SHOTS}/04-cuenta-regresiva.png` })
    await expect(win.getByTestId('countdown')).toBeHidden({ timeout: 8000 })
    await expect(win.getByTestId('beat-counter').locator('span.on')).toHaveCount(1, { timeout: 3000 })
    await win.waitForTimeout(3500)
    await win.screenshot({ path: `${SHOTS}/05-reproduciendo.png` })

    // Gráfico de pulsaciones cromático: los dos lados dibujan líneas de colores mientras suena.
    for (const id of ['pulse-left', 'pulse-right']) {
      const canvas = win.getByTestId(id)
      await expect(canvas).toBeVisible()
      // Las pruebas se compilan sin los tipos del navegador: se describe solo lo que se usa del canvas.
      type Canvas2D = { width: number; height: number; getContext(t: '2d'): { getImageData(x: number, y: number, w: number, h: number): { data: ArrayLike<number> } } }
      const colored = await canvas.evaluate((el) => {
        const c = el as unknown as Canvas2D
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        let n = 0
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40) n++
        return n
      })
      expect(colored).toBeGreaterThan(500)
    }
    await win.keyboard.press(' ')

    await win.getByRole('button', { name: '← Biblioteca' }).click()
    await expect(win.getByTestId('beatmap-list')).toContainText('4 marcadores')
  } finally {
    await app.close()
  }

  // Los datos persisten en el PostgreSQL embebido tras reiniciar la app.
  ;({ app, win } = await launch(dataDir))
  try {
    await expect(win.getByTestId('song-title')).toHaveText('Cover de prueba', { timeout: 30000 })
    await expect(win.getByTestId('beatmap-list')).toContainText('4 marcadores')
  } finally {
    await app.close()
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('metrónomo al 300 %, tipo de sonido y conteo 1-2-3-4 del bot antes del coro', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'bpc-e2e-'))
  // 100 BPM (un pulso cada 600 ms), la música empieza en 2,0 s.
  const { samples, sampleRate } = synthClicks({ bpm: 100, startMs: 2000, durationS: 20, accentEvery: 4 })
  const wav = join(dataDir, 'Grupo Andino - Conteo.wav')
  await writeFile(wav, encodeWav(samples, sampleRate))

  const { app, win } = await launch(dataDir)
  try {
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
    }, wav)
    await win.getByTestId('import').first().click()
    await expect(win.getByTestId('song-title')).toHaveText('Conteo', { timeout: 30000 })
    await win.getByTestId('open-beatmap').click()
    await expect(win.getByTestId('editor')).toBeVisible({ timeout: 30000 })

    // Volumen hasta 300 % y sonido de madera
    await win.getByTestId('click-sound').selectOption('madera')
    await win.getByTestId('click-volume').fill('3')
    await expect(win.getByTestId('beatmap-props')).toContainText('300 %')

    // Coro 8 pulsos después del inicio (6,8 s) y atajo N para el conteo
    await win.getByTestId('timeline').click({ position: { x: 5, y: 10 } })
    for (let i = 0; i < 9; i++) await win.keyboard.press('ArrowRight')
    await win.keyboard.press('c')
    await win.keyboard.press('n')
    await expect(win.getByTestId('count-in-toggle')).toBeChecked()
    await expect(win.getByTestId('marker-list')).toContainText('1-2-3-4')
    await expect(win.getByTestId('save-state')).toHaveText('Guardado', { timeout: 10000 })

    // Reproducir desde el principio: el bot cuenta 1, 2, 3, 4 justo antes del coro
    await win.keyboard.press('Escape')
    await win.keyboard.press('Home')
    await win.keyboard.press(' ')
    const seen = new Set<string>()
    let announced = ''
    const deadline = Date.now() + 9000
    while (Date.now() < deadline && seen.size < 4) {
      const el = win.getByTestId('count-in')
      if (await el.isVisible().catch(() => false)) {
        seen.add((await el.textContent()) ?? '')
        announced = (await win.getByTestId('announcement').textContent().catch(() => '')) ?? ''
      }
      await win.waitForTimeout(50)
    }
    await win.screenshot({ path: `${SHOTS}/06-conteo-bot.png` })
    await win.keyboard.press(' ')
    expect([...seen].sort()).toEqual(['1', '2', '3', '4'])
    expect(announced).toContain('Coro')

    // Los ajustes se guardan con el beatmap
    await win.getByRole('button', { name: '← Biblioteca' }).click()
    await win.getByTestId('open-beatmap').click()
    await expect(win.getByTestId('editor')).toBeVisible({ timeout: 30000 })
    await expect(win.getByTestId('click-sound')).toHaveValue('madera')
    await expect(win.getByTestId('click-volume')).toHaveValue('3')
    await expect(win.getByTestId('marker-list')).toContainText('1-2-3-4')

    // El BPM acepta hasta 500
    await win.keyboard.press('Escape')
    await win.getByTestId('bpm-input').fill('450')
    await win.getByTestId('bpm-input').press('Enter')
    await expect(win.getByTestId('bpm-chip')).toContainText('450 BPM')
    await win.getByTestId('bpm-input').fill('900')
    await win.getByTestId('bpm-input').press('Enter')
    await expect(win.getByTestId('bpm-chip')).toContainText('500 BPM')
  } finally {
    await app.close()
    await rm(dataDir, { recursive: true, force: true })
  }
})
