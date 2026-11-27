import { BpmDetector } from '@shared/analysis/BpmDetector'
import { mixToMono } from '@shared/analysis/waveform'
import type { SongData } from '@shared/domain/types'

export const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer

export function monoSamples(buffer: AudioBuffer): Float32Array {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
  return mixToMono(channels)
}

/** Decodifica el audio, detecta BPM e inicio, y guarda el resultado en la base de datos. */
export async function analyzeSong(song: SongData): Promise<SongData> {
  const bytes = await window.api.readSongAudio(song.id)
  const ctx = new OfflineAudioContext(1, 1, 44100)
  const buffer = await ctx.decodeAudioData(toArrayBuffer(bytes))
  const result = new BpmDetector().detect(monoSamples(buffer), buffer.sampleRate)
  return window.api.updateSongAnalysis(song.id, result, buffer.duration * 1000)
}
