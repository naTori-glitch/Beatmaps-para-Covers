import { contextBridge, ipcRenderer } from 'electron'
import { channel, IPC_CHANNELS, type BeatmapsApi } from '@shared/ipc'

/** Expone solo la API tipada; la ventana no tiene acceso a Node ni a Electron. */
const api = Object.fromEntries(
  IPC_CHANNELS.map((name) => [name, (...args: unknown[]) => ipcRenderer.invoke(channel(name), ...args)])
) as unknown as BeatmapsApi

contextBridge.exposeInMainWorld('api', api)
