import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { BarChart3, BookOpen, CalendarDays, Flame, FolderOpen, Home, Menu, Play, RotateCcw, Search, Settings, Target, Pause, NotebookPen } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { cx } from './ui'
import { clock, today } from '../lib/dates'
import { focusMs, useNow, useTimer, pauseTimer, resumeTimer } from '../lib/timer'
import { openStart } from '../lib/ui-store'
import StartSheet from './StartSheet'
import SessionEndModal from './SessionEndModal'

const MAIN = [
  { to: '/', label: 'الرئيسية', icon: Home, end: true },
  { to: '/subjects', label: 'موادي', icon: BookOpen },
  { to: '/schedule', label: 'الجدول', icon: CalendarDays },
  { to: '/library', label: 'مكتبتي', icon: FolderOpen },
]
export const MORE = [
  { to: '/reviews', label: 'مراجعة اليوم', icon: RotateCcw },
  { to: '/exams', label: 'الامتحانات', icon: NotebookPen },
  { to: '/streak', label: 'الالتزام', icon: Flame },
  { to: '/stats', label: 'الإحصائيات', icon: BarChart3 },
  { to: '/goals', label: 'الأهداف', icon: Target },
  { to: '/search', label: 'البحث', icon: Search },
  { to: '/settings', label: 'الإعدادات', icon: Settings },
]

function MiniTimer() {
  const t = useTimer()
  const loc = useLocation()
  const nav = useNavigate()
  const now = useNow(!!t)
  const subject = useLiveQuery(() => (t ? db.subjects.get(t.subjectId) : undefined), [t?.subjectId])
  if (!t || loc.pathname === '/timer') return null
  const running = !!t.runStart
  const label = t.phase === 'break' ? 'استراحة' : t.phase === 'roundDone' ? 'انتهت الجولة' : t.phase === 'breakDone' ? 'انتهت الاستراحة' : running ? '' : 'متوقف'
  return (
    <div className="sticky top-0 z-30 border-b border-brand-700/20 bg-brand-600 text-white shadow">
      <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2">
        <button onClick={() => nav('/timer')} className="flex min-w-0 flex-1 items-center gap-2 text-start">
          <span className="text-lg">{subject?.icon || '📖'}</span>
          <span className="truncate font-medium">{subject?.name}</span>
          {label && <span className="rounded-full bg-white/20 px-2 text-xs">{label}</span>}
        </button>
        <span className="tabular text-lg font-semibold">{clock(focusMs(t, now) / 1000)}</span>
        {t.phase === 'focus' && (
          <button aria-label={running ? 'إيقاف مؤقت' : 'استئناف'} onClick={() => (running ? pauseTimer() : resumeTimer())} className="rounded-lg bg-white/20 p-1.5">
            {running ? <Pause size={18} /> : <Play size={18} />}
          </button>
        )}
      </div>
    </div>
  )
}

export default function Layout() {
  const loc = useLocation()
  const nav = useNavigate()
  const t = useTimer()
  const dueCount = useLiveQuery(() => db.reviews.where('dueDate').belowOrEqual(today()).filter((r) => !r.doneAt).count(), [])
  const isMoreActive = MORE.some((m) => loc.pathname.startsWith(m.to)) || loc.pathname === '/more'

  return (
    <div className="min-h-screen md:flex">
      {/* Sidebar (desktop) */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-l border-stone-200 bg-sand-50 p-4 md:flex dark:border-white/5 dark:bg-ink-800/60">
        <div className="mb-6 flex items-center gap-2 px-2">
          <img src="./icon.svg" className="h-9 w-9" alt="" />
          <div className="font-bold">مُخطِّط التعلّم</div>
        </div>
        <button onClick={() => (t ? nav('/timer') : openStart())} className="mb-4 flex items-center justify-center gap-2 rounded-xl bg-brand-600 py-2.5 font-medium text-white hover:bg-brand-700">
          <Play size={18} /> {t ? 'الجلسة الجارية' : 'ابدأ المذاكرة'}
        </button>
        <nav className="flex flex-col gap-1">
          {[...MAIN, ...MORE].map((m, i) => (
            <div key={m.to}>
              {i === MAIN.length && <div className="my-2 border-t border-stone-200 dark:border-white/10" />}
              <NavLink to={m.to} end={'end' in m} className={({ isActive }) => cx('flex items-center gap-3 rounded-xl px-3 py-2', isActive ? 'bg-brand-100 font-semibold text-brand-800 dark:bg-brand-900/50 dark:text-brand-100' : 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-white/5')}>
                <m.icon size={19} /> <span className="flex-1">{m.label}</span>
                {m.to === '/reviews' && !!dueCount && <span className="rounded-full bg-amber-500 px-1.5 text-xs text-white">{dueCount}</span>}
              </NavLink>
            </div>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        <MiniTimer />
        {/* top bar (mobile) */}
        <div className="flex items-center justify-between px-4 pt-3 md:hidden">
          <div className="flex items-center gap-2">
            <img src="./icon.svg" className="h-7 w-7" alt="" />
            <span className="font-bold text-brand-800 dark:text-brand-200">مُخطِّط التعلّم</span>
          </div>
          <button onClick={() => nav('/more')} aria-label="المزيد" className={cx('relative rounded-xl p-2', isMoreActive ? 'bg-brand-100 text-brand-800 dark:bg-brand-900/50 dark:text-brand-100' : 'text-stone-600 dark:text-stone-300')}>
            <Menu size={22} />
            {!!dueCount && <span className="absolute left-1 top-1 h-2.5 w-2.5 rounded-full bg-amber-500" />}
          </button>
        </div>
        <main className="mx-auto max-w-3xl px-4 pb-28 pt-3 md:pb-10 md:pt-6">
          <Outlet />
        </main>
      </div>

      {/* Bottom nav (mobile) */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-sand-50/95 backdrop-blur md:hidden dark:border-white/10 dark:bg-ink-800/95">
        <div className="mx-auto grid max-w-md grid-cols-5 items-end">
          {MAIN.slice(0, 2).map((m) => <NavItem key={m.to} {...m} />)}
          <div className="flex justify-center">
            <button onClick={() => (t ? nav('/timer') : openStart())} aria-label="ابدأ" className={cx('-mt-5 flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg ring-4 ring-sand-100 dark:ring-ink-900', t ? 'bg-amber-500' : 'bg-brand-600')}>
              {t ? <span className="text-xs font-bold">جارية</span> : <Play size={26} fill="currentColor" />}
            </button>
          </div>
          {MAIN.slice(2).map((m) => <NavItem key={m.to} {...m} />)}
        </div>
      </nav>

      <StartSheet />
      <SessionEndModal />
    </div>
  )
}

function NavItem({ to, label, icon: Icon, end }: { to: string; label: string; icon: typeof Home; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[11px]', isActive ? 'font-semibold text-brand-700 dark:text-brand-300' : 'text-stone-500 dark:text-stone-400')}>
      <Icon size={22} />
      {label}
    </NavLink>
  )
}
