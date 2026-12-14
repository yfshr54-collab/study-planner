import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { db } from '../db/db'
import { Card, IconBtn, PageHeader, ProgressBar, cx, Button, Field, Input, toast } from '../components/ui'
import { WEEKDAYS_SHORT, addDays, dayKey, dur, fmtDate, hours, num, orderedWeekdays, parseDay, today, weekStartKey } from '../lib/dates'
import { computeStreak, minutesByDay } from '../lib/stats'
import { saveSettings, useSettings } from '../lib/settings'

export default function Streak() {
  const st = useSettings()
  const [month, setMonth] = useState(today().slice(0, 7))
  const [goal, setGoal] = useState<number | null>(null)
  const data = useLiveQuery(async () => {
    const info = await computeStreak()
    const sessions = await db.sessions.toArray()
    return { info, byDay: minutesByDay(sessions) }
  }, [st.minMinutesForStreak, st.restWeekdays.join()])
  if (!data) return null

  const first = parseDay(month + '-01')
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const lead = orderedWeekdays().indexOf(first.getDay())
  const cells = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
  const t = today()
  const shift = (n: number) => { const d = new Date(first); d.setMonth(d.getMonth() + n); setMonth(dayKey(d).slice(0, 7)) }

  const monthDays = cells.filter(Boolean) as string[]
  const passed = monthDays.filter((d) => d <= t)
  const isRestDay = (d: string) => data.info.rest.has(d) || st.restWeekdays.includes(parseDay(d).getDay())
  const studiedCount = passed.filter((d) => data.info.studied.has(d)).length
  const tracked = (d: string) => !!data.info.firstDay && d >= data.info.firstDay && d < t
  const missed = passed.filter((d) => tracked(d) && !data.info.studied.has(d) && !isRestDay(d)).length
  const monthMin = monthDays.reduce((a, d) => a + (data.byDay.get(d) || 0), 0)

  const ws = weekStartKey()
  const weekMin = Array.from({ length: 7 }, (_, i) => data.byDay.get(addDays(ws, i)) || 0).reduce((a, b) => a + b, 0)
  const goalMin = st.weeklyGoalHours * 60

  const level = (m: number) => (m <= 0 ? 0 : m < st.minMinutesForStreak ? 1 : m < 60 ? 2 : m < 120 ? 3 : 4)
  const shade = ['', 'bg-brand-100 dark:bg-brand-900/40', 'bg-brand-200 dark:bg-brand-800', 'bg-brand-400 text-white', 'bg-brand-600 text-white']

  const toggleRest = async (d: string) => {
    if (data.info.studied.has(d)) return
    const ex = await db.dayMarks.get(d)
    if (ex) await db.dayMarks.delete(d)
    else await db.dayMarks.put({ date: d, type: 'rest' })
    toast(ex ? 'أُلغي يوم الراحة' : 'سُجّل يوم راحة (لا يكسر السلسلة)')
  }

  return (
    <div>
      <PageHeader title="الالتزام" subtitle="أيام المذاكرة والاستمرارية" />
      <div className="grid grid-cols-2 gap-2">
        <Card className="text-center">
          <div className="text-3xl">🔥</div>
          <div className="text-2xl font-bold">{num(data.info.current)}</div>
          <div className="text-xs text-stone-500">أيام متتالية</div>
        </Card>
        <Card className="text-center">
          <div className="text-3xl">🏆</div>
          <div className="text-2xl font-bold">{num(data.info.longest)}</div>
          <div className="text-xs text-stone-500">أطول سلسلة</div>
        </Card>
      </div>

      <Card className="mt-3">
        <div className="mb-1 flex justify-between text-sm"><span className="font-semibold">هدف الأسبوع</span><button className="text-brand-700 dark:text-brand-300" onClick={() => setGoal(st.weeklyGoalHours)}>{hours(weekMin)} / {num(st.weeklyGoalHours)} ساعة ✎</button></div>
        <ProgressBar value={goalMin ? (weekMin / goalMin) * 100 : 0} color="#e9b872" />
        <div className="mt-1 text-xs text-stone-500">{weekMin >= goalMin ? 'حققت هدف هذا الأسبوع 🎉' : `متبقٍ ${dur(goalMin - weekMin)}`}</div>
        {goal !== null && (
          <div className="mt-3 flex items-end gap-2">
            <Field label="الهدف الأسبوعي (ساعات)"><Input type="number" min={1} value={goal} onChange={(e) => setGoal(+e.target.value)} /></Field>
            <Button className="mb-3" onClick={async () => { await saveSettings({ weeklyGoalHours: goal || 1 }); setGoal(null) }}>حفظ</Button>
          </div>
        )}
      </Card>

      <Card className="mt-3">
        <div className="mb-3 flex items-center justify-between">
          <IconBtn label="الشهر السابق" onClick={() => shift(-1)}><ChevronRight size={20} /></IconBtn>
          <div className="font-semibold">{fmtDate(month + '-01', { month: 'long', year: 'numeric' })}</div>
          <IconBtn label="الشهر التالي" onClick={() => shift(1)}><ChevronLeft size={20} /></IconBtn>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-stone-500">
          {orderedWeekdays().map((d) => <div key={d} className="py-1">{WEEKDAYS_SHORT[d]}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <div key={i} />
            const m = data.byDay.get(d) || 0
            const rest = isRestDay(d)
            const studied = data.info.studied.has(d)
            const miss = tracked(d) && !studied && !rest
            return (
              <button key={d} title={`${fmtDate(d)}: ${dur(m)}`} onClick={() => d <= t && toggleRest(d)}
                className={cx('relative flex aspect-square flex-col items-center justify-center rounded-lg text-sm', shade[level(m)], d === t && 'ring-2 ring-orange-400', miss && 'text-stone-400', d > t && 'opacity-40')}>
                <span className="tabular">{num(+d.slice(8))}</span>
                {rest && !studied && <span className="text-[10px] leading-none">☕</span>}
                {miss && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-rose-300" />}
              </button>
            )
          })}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-stone-500">
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-brand-200 dark:bg-brand-800" /> ذاكرت</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-brand-600" /> أكثر من ساعتين</span>
          <span>☕ راحة</span>
          <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-rose-300" /> لم أذاكر</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-stone-100 pt-3 text-center text-sm dark:border-white/5">
          <div><b>{num(studiedCount)}</b><div className="text-xs text-stone-500">يوم مذاكرة</div></div>
          <div><b>{num(missed)}</b><div className="text-xs text-stone-500">يوم دون مذاكرة</div></div>
          <div><b>{hours(monthMin)}</b><div className="text-xs text-stone-500">ساعة هذا الشهر</div></div>
        </div>
      </Card>
      <p className="mt-3 text-xs text-stone-500">يُحتسب اليوم في السلسلة إذا ذاكرت {num(st.minMinutesForStreak)} دقيقة على الأقل. اضغط على يوم سابق لتسجيله «يوم راحة» فلا يكسر سلسلتك (مرض، سفر…). أيام الراحة الأسبوعية الثابتة من الإعدادات.</p>
    </div>
  )
}
