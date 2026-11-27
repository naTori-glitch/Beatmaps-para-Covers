import { useEffect, useState } from 'react'

interface Props {
  value: number
  onCommit: (v: number) => void
  step?: number
  min?: number
  max?: number
  suffix?: string
  decimals?: number
  testId?: string
}

/** Campo numérico que confirma al salir o con Enter (evita guardar valores a medio escribir). */
export function NumberField({ value, onCommit, step = 1, min, max, suffix, decimals = 0, testId }: Props) {
  const [text, setText] = useState(value.toFixed(decimals))
  useEffect(() => setText(value.toFixed(decimals)), [value, decimals])

  const commit = () => {
    const v = Number(text.replace(',', '.'))
    if (!Number.isFinite(v)) return setText(value.toFixed(decimals))
    const clamped = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v))
    if (clamped !== value) onCommit(clamped)
    setText(clamped.toFixed(decimals))
  }

  return (
    <span className="number-field">
      <input
        type="number"
        data-testid={testId}
        value={text}
        step={step}
        min={min}
        max={max}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') {
            setText(value.toFixed(decimals))
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
      {suffix && <span className="suffix">{suffix}</span>}
    </span>
  )
}
