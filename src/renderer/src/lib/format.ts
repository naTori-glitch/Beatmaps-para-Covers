import { MARKER_TYPES, type Instrument, type Marker, type MarkerType } from '@shared/domain/types'

/** 83456 → "1:23.456" */
export function formatMs(ms: number, withMs = true): string {
  const sign = ms < 0 ? '-' : ''
  const abs = Math.abs(Math.round(ms))
  const m = Math.floor(abs / 60000)
  const s = Math.floor((abs % 60000) / 1000)
  const rest = abs % 1000
  const base = `${sign}${m}:${String(s).padStart(2, '0')}`
  return withMs ? `${base}.${String(rest).padStart(3, '0')}` : base
}

export const markerTypeInfo = (type: MarkerType) => MARKER_TYPES.find((t) => t.type === type) ?? MARKER_TYPES[0]

export function markerColor(m: Marker, instruments: Instrument[]): string {
  if (m.type === 'solo' && m.instrument) {
    const inst = instruments.find((i) => i.key === m.instrument)
    if (inst) return inst.color
  }
  return markerTypeInfo(m.type).color
}

export function defaultLabel(type: MarkerType, instrument: string | undefined, instruments: Instrument[]): string {
  if (type === 'solo') {
    const name = instruments.find((i) => i.key === instrument)?.name
    return name ? `Solo de ${name.split(' (')[0].toLowerCase()}` : 'Solo'
  }
  return markerTypeInfo(type).label
}

/** Texto que dice el bot. */
export function announcementText(m: Marker, instruments: Instrument[]): string {
  if (m.announceText?.trim()) return m.announceText.trim()
  if (m.type === 'solo') return defaultLabel('solo', m.instrument, instruments)
  return m.label || markerTypeInfo(m.type).label
}
