import { useState } from 'react'
import { Input } from '@/components/ui/input'

const trim = (n: number, decimals: number) => String(Number(n.toFixed(decimals)))

/** A small number box: typing is a draft until Enter or blur; Escape drops it. */
export function NumberBox({ label, value, decimals, onCommit, className }: { label: string; value: number; decimals: number; onCommit: (n: number) => void; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    const n = Number(draft)
    if (draft.trim() !== '' && Number.isFinite(n)) onCommit(n)
    setDraft(null)
  }
  return (
    <Input
      aria-label={label}
      inputMode="decimal"
      className={className ?? 'h-7 w-[4.5rem] px-2 text-right font-mono text-xs tabular-nums'}
      value={draft ?? trim(value, decimals)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') setDraft(null)
      }}
    />
  )
}
