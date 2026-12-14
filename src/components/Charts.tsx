import { useState } from 'react'
import { cx } from './ui'
import { dur, num } from '../lib/dates'

export interface PairDatum { key: string; label: string; full: string; planned: number; actual: number }

/** Grouped bars: planned (amber) vs actual (green) per period bucket. One axis (minutes). */
export function PlanActualChart({ data }: { data: PairDatum[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const max = Math.max(30, ...data.map((d) => Math.max(d.planned, d.actual)))
  const step = max <= 60 ? 15 : max <= 180 ? 60 : max <= 480 ? 120 : 240
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step)
  const H = 160
  const dense = data.length > 14
  return (
    <div>
      <div className="mb-2 flex items-center gap-4 text-xs text-stone-600 dark:text-stone-300">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--c-planned)' }} /> المخطط</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--c-actual)' }} /> الفعلي</span>
        <button onClick={() => setTable(!table)} className="ms-auto text-brand-700 dark:text-brand-300">{table ? 'عرض كرسم' : 'عرض كجدول'}</button>
      </div>
      {table ? (
        <table className="w-full text-sm">
          <thead><tr className="text-stone-500"><th className="py-1 text-start font-normal">اليوم</th><th className="font-normal">المخطط</th><th className="font-normal">الفعلي</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.key} className="border-t border-stone-100 dark:border-white/5"><td className="py-1">{d.full}</td><td className="text-center">{dur(d.planned)}</td><td className="text-center font-medium">{dur(d.actual)}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="relative">
          <div className="flex" style={{ height: H + 22 }}>
            {/* y axis */}
            <div className="relative w-9 shrink-0 text-[10px] text-stone-400" style={{ height: H }}>
              {ticks.map((t) => <span key={t} className="absolute left-1 -translate-y-1/2" style={{ bottom: (t / top) * H - 0 }}>{t >= 60 ? `${num(t / 60)}س` : num(t)}</span>)}
            </div>
            <div className="relative flex-1">
              {ticks.map((t) => <div key={t} className="absolute inset-x-0 border-t border-stone-200/70 dark:border-white/5" style={{ bottom: (t / top) * H + 22 }} />)}
              <div className="absolute inset-x-0 bottom-0 flex items-end" style={{ height: H + 22 }}>
                {data.map((d, i) => (
                  <div key={d.key} className="relative flex h-full flex-1 flex-col items-center justify-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(hover === i ? null : i)}>
                    <div className={cx('flex w-full items-end justify-center gap-[2px] px-[1px]', hover === i && 'rounded-t bg-stone-900/5 dark:bg-white/5')} style={{ height: H }}>
                      <div className="w-full max-w-3 rounded-t-[4px]" style={{ height: `${(d.planned / top) * 100}%`, background: 'var(--c-planned)', minHeight: d.planned ? 2 : 0 }} />
                      <div className="w-full max-w-3 rounded-t-[4px]" style={{ height: `${(d.actual / top) * 100}%`, background: 'var(--c-actual)', minHeight: d.actual ? 2 : 0 }} />
                    </div>
                    <div className="h-[22px] pt-1 text-[10px] text-stone-500">{dense && i % 3 !== 0 ? '' : d.label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          {hover !== null && data[hover] && (
            <div className="pointer-events-none absolute top-0 z-10 rounded-lg bg-stone-900/90 px-3 py-2 text-xs text-white shadow" style={{ left: `${Math.min(70, Math.max(5, ((data.length - hover - 0.5) / data.length) * 100))}%` }}>
              <div className="mb-1 font-semibold">{data[hover].full}</div>
              <div>المخطط: {dur(data[hover].planned)}</div>
              <div>الفعلي: {dur(data[hover].actual)}</div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Horizontal bars, one per entity, in the entity's own color; values labelled in text color. */
export function HBars({ rows, format }: { rows: { key: string; label: string; icon?: string; color: string; value: number; sub?: string }[]; format: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.key} title={`${r.label}: ${format(r.value)}`}>
          <div className="mb-1 flex justify-between text-sm"><span>{r.icon} {r.label}</span><span className="font-semibold">{format(r.value)}{r.sub && <span className="font-normal text-stone-500"> {r.sub}</span>}</span></div>
          <div className="h-2.5 rounded-full bg-stone-100 dark:bg-white/5"><div className="h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: r.color, minWidth: r.value ? 4 : 0 }} /></div>
        </div>
      ))}
    </div>
  )
}
