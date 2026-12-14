import { type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type TextareaHTMLAttributes, type SelectHTMLAttributes, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight, X } from 'lucide-react'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

export function Card({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={cx('rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,.04)] ring-1 ring-stone-900/5 dark:bg-ink-800 dark:ring-white/5', onClick && 'cursor-pointer active:scale-[.99] transition', className)}>
      {children}
    </div>
  )
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft'
export function Button({ variant = 'primary', size = 'md', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'lg' }) {
  const v: Record<BtnVariant, string> = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 disabled:bg-stone-300 dark:disabled:bg-stone-700',
    secondary: 'bg-white text-stone-700 ring-1 ring-stone-300 hover:bg-stone-50 dark:bg-ink-800 dark:text-stone-200 dark:ring-white/15',
    ghost: 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-white/5',
    danger: 'bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-900/30 dark:text-rose-200',
    soft: 'bg-brand-50 text-brand-700 hover:bg-brand-100 dark:bg-brand-900/40 dark:text-brand-200',
  }
  const s = { sm: 'h-8 px-3 text-sm', md: 'h-10 px-4', lg: 'h-12 px-5 text-lg' }[size]
  return <button type="button" {...p} className={cx('inline-flex items-center justify-center gap-2 rounded-xl font-medium transition active:scale-[.98] disabled:cursor-not-allowed', v[variant], s, className)} />
}

export function IconBtn({ className, label, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...p} className={cx('inline-flex h-9 w-9 items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-white/10', className)} />
}

export function PageHeader({ title, subtitle, back, actions }: { title: ReactNode; subtitle?: ReactNode; back?: boolean | string; actions?: ReactNode }) {
  const nav = useNavigate()
  return (
    <div className="mb-4 flex items-center gap-2">
      {back && (
        <IconBtn label="رجوع" onClick={() => (typeof back === 'string' ? nav(back) : nav(-1))}>
          <ChevronRight size={22} />
        </IconBtn>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-bold">{title}</h1>
        {subtitle && <div className="text-sm text-stone-500 dark:text-stone-400">{subtitle}</div>}
      </div>
      {actions}
    </div>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between">
      <h2 className="text-base font-semibold text-stone-700 dark:text-stone-200">{children}</h2>
      {action}
    </div>
  )
}

export function ProgressBar({ value, color, className }: { value: number; color?: string; className?: string }) {
  return (
    <div className={cx('h-2 w-full overflow-hidden rounded-full bg-stone-200/80 dark:bg-white/10', className)}>
      <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </div>
  )
}

export function ProgressRing({ value, size = 84, stroke = 8, color = 'var(--color-brand-500)', children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" className="stroke-stone-200 dark:stroke-white/10" />
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" stroke={color} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (v / 100) * c} style={{ transition: 'stroke-dashoffset .5s' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  )
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', className)}>{children}</span>
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-stone-300 px-6 py-10 text-center dark:border-white/15">
      <div className="mb-3 text-4xl">{icon}</div>
      <div className="font-semibold">{title}</div>
      {text && <p className="mt-1 max-w-sm text-sm text-stone-500 dark:text-stone-400">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = ''
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className={cx('animate-sheet flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-sand-50 shadow-xl sm:rounded-3xl dark:bg-ink-800', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <h3 className="text-lg font-bold">{title}</h3>
          <IconBtn label="إغلاق" onClick={onClose}><X size={20} /></IconBtn>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="safe-bottom flex gap-2 border-t border-stone-200 px-5 py-3 dark:border-white/10">{footer}</div>}
      </div>
    </div>
  )
}

/** `group`: for buttons/chips. A <label> would forward taps on its text to the first button inside it. */
export function Field({ label, children, hint, group }: { label: string; children: ReactNode; hint?: string; group?: boolean }) {
  const Tag = group ? 'div' : 'label'
  return (
    <Tag className="mb-3 block">
      <div className="mb-1 text-sm font-medium text-stone-600 dark:text-stone-300">{label}</div>
      {children}
      {hint && <div className="mt-1 text-xs text-stone-500">{hint}</div>}
    </Tag>
  )
}

const inputCls = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 dark:border-white/15 dark:bg-ink-900'
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, p.className)} />
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={cx(inputCls, p.className)} />
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, p.className)} />

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-3 py-2 text-start">
      <div>
        <div className="font-medium">{label}</div>
        {hint && <div className="text-xs text-stone-500 dark:text-stone-400">{hint}</div>}
      </div>
      <span className={cx('relative h-6 w-11 shrink-0 rounded-full transition', checked ? 'bg-brand-500' : 'bg-stone-300 dark:bg-stone-600')}>
        <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', checked ? 'right-0.5' : 'right-[22px]')} />
      </span>
    </button>
  )
}

export function Chips<T extends string | number>({ options, value, onChange, multi }: { options: { value: T; label: ReactNode }[]; value: T | T[]; onChange: (v: T) => void; multi?: boolean }) {
  const active = (v: T) => (multi ? (value as T[]).includes(v) : value === v)
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={String(o.value)} type="button" onClick={() => onChange(o.value)} className={cx('rounded-full px-3 py-1.5 text-sm transition', active(o.value) ? 'bg-brand-600 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-300 dark:bg-ink-900 dark:text-stone-300 dark:ring-white/15')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function SubjectIcon({ icon, color, size = 40 }: { icon: string; color: string; size?: number }) {
  return (
    <div className="flex shrink-0 items-center justify-center rounded-xl" style={{ width: size, height: size, background: color + '22', fontSize: size * 0.5 }}>
      {icon}
    </div>
  )
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-xl bg-stone-200/70 p-1 dark:bg-white/10">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} className={cx('flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition', value === o.value ? 'bg-white shadow-sm dark:bg-ink-800' : 'text-stone-600 dark:text-stone-300')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

let toastTimer: number | undefined
export function toast(msg: string) {
  let el = document.getElementById('toast')
  if (!el) {
    el = document.createElement('div')
    el.id = 'toast'
    el.className = 'pointer-events-none fixed left-1/2 bottom-24 z-[60] -translate-x-1/2 rounded-xl bg-stone-900/90 px-4 py-2 text-sm text-white shadow-lg transition-opacity md:bottom-8'
    document.body.appendChild(el)
  }
  el.textContent = msg
  el.style.opacity = '1'
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => { if (el) el.style.opacity = '0' }, 2200)
}
