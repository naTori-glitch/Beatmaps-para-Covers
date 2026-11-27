import type { BeatmapsApi } from '../shared/ipc'

declare global {
  interface Window {
    api: BeatmapsApi
  }
}

export {}
