import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, rm, stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'

export const SUPPORTED_AUDIO = ['mp3', 'wav', 'ogg', 'flac', 'm4a']
export const MAX_AUDIO_BYTES = 200 * 1024 * 1024

export interface StoredAudio {
  fileKey: string
  format: string
  sha256: string
  originalName: string
  sizeBytes: number
}

/** Guarda el audio fuera de la base de datos: `<carpeta>/audio/<sha256>.<ext>`. */
export class AudioStorage {
  private readonly dir: string

  constructor(rootDir: string) {
    this.dir = join(rootDir, 'audio')
  }

  async store(filePath: string): Promise<StoredAudio> {
    const format = extname(filePath).slice(1).toLowerCase()
    if (!SUPPORTED_AUDIO.includes(format)) {
      throw new Error(`Formato no soportado: .${format}. Usa ${SUPPORTED_AUDIO.join(', ')}.`)
    }
    const info = await stat(filePath)
    if (info.size > MAX_AUDIO_BYTES) throw new Error('El archivo supera los 200 MB')

    const bytes = await readFile(filePath)
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const fileKey = `${sha256}.${format}`
    await mkdir(this.dir, { recursive: true })
    await copyFile(filePath, join(this.dir, fileKey))
    return { fileKey, format, sha256, originalName: basename(filePath), sizeBytes: info.size }
  }

  async read(fileKey: string): Promise<Buffer> {
    return readFile(join(this.dir, basename(fileKey)))
  }

  async remove(fileKey: string): Promise<void> {
    await rm(join(this.dir, basename(fileKey)), { force: true })
  }
}
