import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Coffee, Minimize2, Pause, Play, Square, SkipForward, Zap, Timer as TimerIcon, FileText } from 'lucide-react'
import { db } from '../db/db'
import { Button, Empty, cx } from '../components/ui'
import { clock, dur, num } from '../lib/dates'
import { breakRemainingMs, discardTimer, finishTimer, focusMs, nextRound, pauseTimer, resumeTimer, roundRemainingMs, startBreak, switchMode, useNow, useTimer } from '../lib/timer'
import { showEnded } from '../lib/ui-store'
import { fileIcon } from '../lib/files'

export default function TimerPage() {
  const t = useTimer()
  const nav = useNavigate()
  const now = useNow(!!t, 500)
  const subject = useLiveQuery(() => (t ? db.subjects.get(t.subjectId) : undefined), [t?.subjectId])
  const lesson = useLiveQuery(() => (t?.lessonId ? db.lessons.get(t.lessonId) : undefined), [t?.lessonId])
  const files = useLiveQuery(() => (t?.lessonId ? db.files.where('lessonIds').equals(t.lessonId).filter((f) => !f.deletedAt).toArray() : []), [t?.lessonId])
  const wake = useRef<WakeLockSentinel | null>(null)
  const focusMode = t?.mode === 'focus'

  useEffect(() => {
    if (!t) return
    const req = async () => {
      try { wake.current = await navigator.wakeLock?.request('screen') } catch { /* not allowed */ }
    }
    req()
    const vis = () => document.visibilityState === 'visible' && req()
    document.addEventListener('visibilitychange', vis)
    return () => {
      document.removeEventListener('visibilitychange', vis)
      wake.current?.release().catch(() => {})
    }
  }, [!!t]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!t) {
    return <Empty icon="⏱️" title="لا توجد جلسة جارية" text="ابدأ جلسة جديدة من زر «ابدأ» في الأسفل أو من خطة اليوم." action={<Button onClick={() => nav('/')}>إلى الرئيسية</Button>} />
  }

  const running = !!t.runStart
  const f = focusMs(t, now)
  const finish = async () => {
    const s = await finishTimer()
    nav(-1)
    if (s) showEnded(s)
  }
  const cancel = () => {
    if (confirm('إلغاء الجلسة دون حفظ؟')) { discardTimer(); nav('/') }
  }

  let big = clock(f / 1000)
  let caption = running ? 'وقت التركيز' : 'متوقف مؤقتًا'
  let progress = 0
  if (focusMode && t.phase === 'focus') {
    const rem = roundRemainingMs(t, now)
    big = clock(rem / 1000)
    caption = running ? `الجولة ${num(t.rounds + 1)} · متبقٍ` : 'متوقف مؤقتًا'
    progress = 1 - rem / (t.roundMinutes * 60000)
  }
  if (t.phase === 'roundDone' || t.phase === 'breakDone') {
    caption = t.phase === 'roundDone' ? 'اكتملت الجولة ✓' : 'جاهز للجولة التالية'
    progress = t.phase === 'roundDone' ? 1 : 0
  }
  if (t.phase === 'break') {
    const rem = breakRemainingMs(t, now)
    big = clock(rem / 1000)
    caption = 'استراحة ☕'
    progress = 1 - rem / (t.breakMinutes * 60000)
  }

  const dark = focusMode
  const R = 120
  const C = 2 * Math.PI * R

  return (
    <div className={cx('fixed inset-0 z-50 flex flex-col overflow-y-auto', dark ? 'bg-[#141a19] text-stone-100' : 'bg-sand-100 dark:bg-ink-900')}>
      <div className="flex items-center justify-between p-4">
        <button onClick={() => nav(-1)} className="flex items-center gap-1 rounded-xl px-3 py-2 text-sm opacity-70 hover:opacity-100"><Minimize2 size={18} /> تصغير</button>
        <button onClick={() => switchMode(focusMode ? 'free' : 'focus')} className="flex items-center gap-1 rounded-xl px-3 py-2 text-sm opacity-70 hover:opacity-100">
          {focusMode ? <><TimerIcon size={18} /> مؤقت عادي</> : <><Zap size={18} /> وضع التركيز</>}
        </button>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-6 pb-10">
        <div className="mb-1 text-4xl">{subject?.icon}</div>
        <div className="text-xl font-bold">{subject?.name}</div>
        {lesson && <div className="mt-1 opacity-70">{lesson.title}</div>}

        <div className="relative my-8 flex items-center justify-center" style={{ width: 2 * R + 20, height: 2 * R + 20 }}>
          <svg width={2 * R + 20} height={2 * R + 20} className="absolute -rotate-90">
            <circle cx={R + 10} cy={R + 10} r={R} strokeWidth={6} fill="none" className={dark ? 'stroke-white/10' : 'stroke-stone-200 dark:stroke-white/10'} />
            {(focusMode || t.phase !== 'focus') && (
              <circle cx={R + 10} cy={R + 10} r={R} strokeWidth={6} fill="none" stroke={t.phase === 'break' ? '#e9b872' : '#4f9584'} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C - Math.max(0, Math.min(1, progress)) * C} />
            )}
          </svg>
          <div className="text-center">
            <div className={cx('tabular text-6xl font-semibold tracking-tight', !running && t.phase === 'focus' && 'opacity-50')}>{big}</div>
            <div className="mt-2 text-sm opacity-60">{caption}</div>
            {focusMode && <div className="mt-1 text-xs opacity-50">إجمالي التركيز {clock(f / 1000)}</div>}
          </div>
        </div>

        {t.phase === 'roundDone' && (
          <div className="mb-6 text-center">
            <div className="mb-3 text-lg font-semibold">أحسنت! أنهيت الجولة {num(t.rounds)} 🎯</div>
            <div className="flex justify-center gap-2">
              <Button onClick={startBreak}><Coffee size={18} /> استراحة</Button>
              <Button variant="secondary" onClick={nextRound}><SkipForward size={18} /> جولة جديدة</Button>
            </div>
          </div>
        )}
        {t.phase === 'break' && (
          <Button variant="secondary" className="mb-6" onClick={nextRound}><SkipForward size={18} /> إنهاء الاستراحة والبدء</Button>
        )}
        {t.phase === 'breakDone' && (
          <div className="mb-6 text-center">
            <div className="mb-3 text-lg font-semibold">انتهت الاستراحة</div>
            <Button onClick={nextRound}><Play size={18} /> ابدأ الجولة {num(t.rounds + 1)}</Button>
          </div>
        )}

        {focusMode && t.phase === 'focus' && t.rounds === 0 && (
          <div className="mb-6 flex gap-2">
            {[25, 45, 60].map((m) => (
              <button key={m} onClick={() => switchMode('focus', m)} className={cx('rounded-full px-3 py-1 text-sm', t.roundMinutes === m ? 'bg-brand-500 text-white' : 'bg-white/10')}>{num(m)} د</button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-4">
          {t.phase === 'focus' && (
            <button onClick={() => (running ? pauseTimer() : resumeTimer())} aria-label={running ? 'إيقاف مؤقت' : 'استئناف'} className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-600 text-white shadow-lg active:scale-95">
              {running ? <Pause size={34} fill="currentColor" /> : <Play size={34} fill="currentColor" />}
            </button>
          )}
          <button onClick={finish} aria-label="إنهاء الجلسة" className={cx('flex h-14 items-center gap-2 rounded-full px-5 font-medium active:scale-95', dark ? 'bg-white/10' : 'bg-white ring-1 ring-stone-300 dark:bg-ink-800 dark:ring-white/10')}>
            <Square size={18} fill="currentColor" /> إنهاء
          </button>
        </div>
        <button onClick={cancel} className="mt-6 text-sm opacity-50 hover:opacity-80">إلغاء دون حفظ</button>

        {!!files?.length && (
          <div className="mt-8 w-full max-w-sm">
            <div className="mb-2 text-center text-xs opacity-60">ملفات الدرس</div>
            <div className="flex flex-wrap justify-center gap-2">
              {files.map((fl) => (
                <button key={fl.id} onClick={() => nav(`/file/${fl.id}`)} className={cx('flex items-center gap-1 rounded-full px-3 py-1.5 text-sm', dark ? 'bg-white/10' : 'bg-white ring-1 ring-stone-200 dark:bg-ink-800')}>
                  <span>{fileIcon(fl)}</span> {fl.name}
                </button>
              ))}
            </div>
          </div>
        )}
        {t.pauseMs > 60000 && <div className="mt-4 text-xs opacity-50"><FileText size={12} className="inline" /> توقفت {dur(t.pauseMs / 60000)} (لا تُحتسب)</div>}
      </div>
    </div>
  )
}
