import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { db, alive } from '../db/db'
import { Card, IconBtn, PageHeader, Segmented, SectionTitle, Textarea, Button, toast } from '../components/ui'
import { HBars, PlanActualChart, type PairDatum } from '../components/Charts'
import { WEEKDAYS_SHORT, addDays, dayKey, dur, fmtDate, hours, num, parseDay, rangeDays, today, weekStartKey } from '../lib/dates'
import { useEnsurePlan } from '../lib/plan'
import { subjectProgress } from '../lib/stats'

type Period = 'day' | 'week' | 'month' | 'all'

function range(p: Period, anchor: string): [string, string] {
  if (p === 'day') return [anchor, anchor]
  if (p === 'week') { const s = weekStartKey(anchor); return [s, addDays(s, 6)] }
  if (p === 'month') { const s = anchor.slice(0, 8) + '01'; const d = parseDay(s); return [s, dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0))] }
  return ['2000-01-01', today()]
}

export default function Stats() {
  const [period, setPeriod] = useState<Period>('week')
  const [anchor, setAnchor] = useState(today())
  const [from, to] = range(period, anchor)
  const shift = (n: number) => {
    if (period === 'day') setAnchor(addDays(anchor, n))
    if (period === 'week') setAnchor(addDays(anchor, 7 * n))
    if (period === 'month') { const d = parseDay(anchor); d.setDate(1); d.setMonth(d.getMonth() + n); setAnchor(dayKey(d)) }
  }

  useEnsurePlan(period !== 'all' ? rangeDays(from, to < today() ? to : today()) : [])
  const data = useLiveQuery(async () => {
    const sessions = await db.sessions.where('date').between(from, to, true, true).toArray()
    const planned = (await db.planned.where('date').between(from, to, true, true).toArray()).filter((p) => p.status !== 'postponed')
    const subjects = (await db.subjects.toArray()).filter(alive)
    const lessons = await db.lessons.filter(alive).toArray()
    const completedIn = lessons.filter((l) => l.completedAt && dayKey(new Date(l.completedAt)) >= from && dayKey(new Date(l.completedAt)) <= to).length
    const reviewsDone = await db.reviews.filter((r) => !!r.doneAt && dayKey(new Date(r.doneAt)) >= from && dayKey(new Date(r.doneAt)) <= to).count()
    return { sessions, planned, subjects, lessons, completedIn, reviewsDone }
  }, [from, to, period])

  if (!data) return null
  const t = today()
  const total = data.sessions.reduce((a, s) => a + s.focusSeconds, 0) / 60
  const pastPlanned = data.planned.filter((p) => p.date < t || (p.date === t && p.status !== 'planned'))
  const adherence = pastPlanned.length ? Math.round((pastPlanned.filter((p) => p.status === 'done').length / pastPlanned.length) * 100) : null
  const plannedMin = data.planned.filter((p) => p.status !== 'skipped').reduce((a, p) => a + p.duration, 0)
  const bySubject = data.subjects.map((s) => ({ s, min: data.sessions.filter((x) => x.subjectId === s.id).reduce((a, x) => a + x.focusSeconds, 0) / 60, plan: data.planned.filter((p) => p.subjectId === s.id && p.status !== 'skipped').reduce((a, p) => a + p.duration, 0) })).sort((a, b) => b.min - a.min)
  const top = bySubject[0]?.min ? bySubject[0] : null
  const done = data.lessons.filter((l) => l.status === 'done' || l.status === 'review').length

  let chart: PairDatum[] = []
  if (period === 'week' || period === 'month') {
    chart = rangeDays(from, to).map((d) => ({
      key: d,
      label: period === 'week' ? WEEKDAYS_SHORT[parseDay(d).getDay()] : num(+d.slice(8)),
      full: fmtDate(d, { weekday: 'long', day: 'numeric', month: 'short' }),
      planned: data.planned.filter((p) => p.date === d && p.status !== 'skipped').reduce((a, p) => a + p.duration, 0),
      actual: data.sessions.filter((s) => s.date === d).reduce((a, s) => a + s.focusSeconds, 0) / 60,
    }))
  }

  const title = period === 'day' ? fmtDate(from) : period === 'week' ? `${fmtDate(from, { day: 'numeric', month: 'short' })} – ${fmtDate(to, { day: 'numeric', month: 'short' })}` : period === 'month' ? fmtDate(from, { month: 'long', year: 'numeric' }) : 'منذ البداية'

  return (
    <div>
      <PageHeader title="الإحصائيات" />
      <Segmented<Period> value={period} onChange={(p) => { setPeriod(p); setAnchor(today()) }} options={[{ value: 'day', label: 'يومي' }, { value: 'week', label: 'أسبوعي' }, { value: 'month', label: 'شهري' }, { value: 'all', label: 'الكل' }]} />
      <div className="my-3 flex items-center justify-between">
        {period !== 'all' ? <IconBtn label="السابق" onClick={() => shift(-1)}><ChevronRight size={20} /></IconBtn> : <span />}
        <div className="font-semibold">{title}</div>
        {period !== 'all' ? <IconBtn label="التالي" onClick={() => shift(1)}><ChevronLeft size={20} /></IconBtn> : <span />}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['ساعات المذاكرة', hours(total), plannedMin ? `من ${hours(plannedMin)} مخططة` : ''],
          ['عدد الجلسات', num(data.sessions.length), data.sessions.length ? `متوسط ${dur(total / data.sessions.length)}` : ''],
          ['الالتزام بالجدول', adherence == null ? '—' : `${num(adherence)}٪`, pastPlanned.length ? `${num(pastPlanned.filter((p) => p.status === 'done').length)} من ${num(pastPlanned.length)} جلسة` : 'لا جلسات مخططة'],
          ['دروس أُكملت', num(data.completedIn), `ومراجعات: ${num(data.reviewsDone)}`],
        ].map(([l, v, s]) => (
          <Card key={l} className="!p-3">
            <div className="text-xs text-stone-500">{l}</div>
            <div className="text-2xl font-bold">{v}</div>
            {s && <div className="text-[11px] text-stone-500">{s}</div>}
          </Card>
        ))}
      </div>

      {chart.length > 0 && (
        <>
          <SectionTitle>المخطط مقابل الفعلي</SectionTitle>
          <Card><PlanActualChart data={chart} /></Card>
        </>
      )}

      <SectionTitle>الوقت حسب المادة</SectionTitle>
      <Card>
        {top && <p className="mb-3 text-sm text-stone-600 dark:text-stone-300">أكثر مادة استغرقت وقتًا: <b>{top.s.icon} {top.s.name}</b> ({num(Math.round((top.min / total) * 100))}٪ من وقتك)</p>}
        {total > 0 ? <HBars rows={bySubject.filter((x) => x.min > 0 || x.plan > 0).map((x) => ({ key: x.s.id, label: x.s.name, icon: x.s.icon, color: x.s.color, value: x.min, sub: x.plan ? `/ ${dur(x.plan)}` : '' }))} format={(v) => dur(v)} />
          : <p className="text-sm text-stone-500">لا توجد جلسات في هذه الفترة.</p>}
      </Card>

      <SectionTitle>نسبة إنجاز المواد</SectionTitle>
      <Card>
        <p className="mb-3 text-sm text-stone-600 dark:text-stone-300">الدروس: <b>{num(done)}</b> مكتمل · <b>{num(data.lessons.length - done)}</b> متبقٍ</p>
        <HBars rows={data.subjects.filter((s) => !s.archived).map((s) => {
          const ls = data.lessons.filter((l) => l.subjectId === s.id)
          return { key: s.id, label: s.name, icon: s.icon, color: s.color, value: subjectProgress(ls), sub: `(${num(ls.filter((l) => l.status === 'done' || l.status === 'review').length)}/${num(ls.length)})` }
        })} format={(v) => `${num(v)}٪`} />
      </Card>

      {period === 'week' && <Reflection week={from} total={total} />}
    </div>
  )
}

function Reflection({ week, total }: { week: string; total: number }) {
  const row = useLiveQuery(() => db.reflections.get(week), [week])
  const [good, setGood] = useState('')
  const [improve, setImprove] = useState('')
  useEffect(() => { setGood(row?.good || ''); setImprove(row?.improve || '') }, [row, week])
  return (
    <>
      <SectionTitle>مراجعة الأسبوع</SectionTitle>
      <Card>
        <p className="mb-3 text-sm text-stone-500">دقيقتان كل نهاية أسبوع تساعدانك على تحسين خطتك. ذاكرت هذا الأسبوع {dur(total)}.</p>
        <div className="mb-1 text-sm font-medium">ما الذي سار جيدًا؟</div>
        <Textarea rows={2} value={good} onChange={(e) => setGood(e.target.value)} />
        <div className="mb-1 mt-3 text-sm font-medium">ما الذي سأحسّنه الأسبوع القادم؟</div>
        <Textarea rows={2} value={improve} onChange={(e) => setImprove(e.target.value)} />
        <Button className="mt-3" size="sm" onClick={async () => { await db.reflections.put({ week, good, improve }); toast('تم الحفظ') }}>حفظ</Button>
      </Card>
    </>
  )
}
