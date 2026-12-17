import { cn } from '@/lib/utils'
import { timeToX } from './timelineLayout'

/** Grey, inert copies of the keyframes inside a collapsed or expanded group, drawn on the group's own row. */
export function GroupKeys({ times, pps, duration }: { times: number[]; pps: number; duration: number }) {
  return (
    <>
      {times.map((t) => (
        <span
          key={t}
          data-testid="group-key"
          className={cn('pointer-events-none absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[1px] bg-muted-foreground/40', t > duration && 'opacity-40')}
          style={{ left: timeToX(t, pps) }}
        />
      ))}
    </>
  )
}
