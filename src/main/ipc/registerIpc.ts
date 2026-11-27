import { writeFile } from 'node:fs/promises'
import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { channel, type BeatmapsApi } from '@shared/ipc'
import type { Services } from '../container'
import { SUPPORTED_AUDIO } from '../services/AudioStorage'

type Handlers = { [K in keyof BeatmapsApi]: (...args: Parameters<BeatmapsApi[K]>) => ReturnType<BeatmapsApi[K]> }

/** Cada método de BeatmapsApi se atiende aquí y se delega al servicio correspondiente. */
export function registerIpc(s: Services, dataDir: string): void {
  const window = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]

  const handlers: Handlers = {
    appInfo: async () => ({ version: app.getVersion(), database: s.db.kind, dataDir }),
    listSongs: () => s.songs.list(),
    importSong: async () => {
      const res = await dialog.showOpenDialog(window(), {
        title: 'Importar canción',
        properties: ['openFile'],
        filters: [{ name: 'Audio', extensions: SUPPORTED_AUDIO }]
      })
      if (res.canceled || res.filePaths.length === 0) return null
      return s.songs.importFile(res.filePaths[0])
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
      const json = await s.beatmaps.exportJson(id)
      const data = await s.beatmaps.get(id)
      const res = await dialog.showSaveDialog(window(), {
        title: 'Exportar beatmap',
        defaultPath: `${data.name.replace(/[\\/:*?"<>|]/g, '_')}.beatmap.json`,
        filters: [{ name: 'Beatmap JSON', extensions: ['json'] }]
      })
      if (res.canceled || !res.filePath) return null
      await writeFile(res.filePath, json, 'utf8')
      return res.filePath
    },
    listInstruments: () => s.instruments.list()
  }

  for (const [name, fn] of Object.entries(handlers)) {
    ipcMain.handle(channel(name as keyof BeatmapsApi), (_event, ...args: unknown[]) =>
      (fn as (...a: unknown[]) => unknown)(...args)
    )
  }
}
