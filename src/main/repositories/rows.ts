/** PGlite y pg devuelven fechas como Date; por IPC viajan como texto ISO. */
export function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString()
  return String(value)
}

/** JSONB llega como objeto en ambos drivers, pero se tolera texto por si acaso. */
export function json<T>(value: unknown): T {
  return (typeof value === 'string' ? JSON.parse(value) : value) as T
}

export const LOCAL_USER = 'local'
