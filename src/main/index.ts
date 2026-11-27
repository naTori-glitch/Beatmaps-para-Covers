import { join } from 'node:path'
import { app, BrowserWindow, dialog, shell } from 'electron'
import { createServices, type Services } from './container'
import { createDatabase } from './db/createDatabase'
import { registerIpc } from './ipc/registerIpc'

// Permite aislar los datos (pruebas automáticas o varios perfiles).
if (process.env.BEATMAPS_DATA_DIR) app.setPath('userData', process.env.BEATMAPS_DATA_DIR)

let services: Services | null = null

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    title: 'Beatmaps para Covers',
    backgroundColor: '#15131f',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  win.once('ready-to-show', () => win.show())
  // Los enlaces externos se abren en el navegador, nunca dentro de la app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(async () => {
  const dataDir = app.getPath('userData')
  try {
    const db = await createDatabase(dataDir)
    services = await createServices(db, dataDir)
    registerIpc(services, dataDir)
  } catch (err) {
    dialog.showErrorBox('No se pudo abrir la base de datos', err instanceof Error ? err.message : String(err))
    app.quit()
    return
  }
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', async () => {
  await services?.db.close()
  services = null
  app.quit()
})
