import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, Flame, MoreHorizontal, Play, Check, HardDriveDownload } from 'lucide-react'
import { db, alive, type PlannedSession } from '../db/db'
import { Badge, Button, Card, Empty, ProgressBar, ProgressRing, SectionTitle, SubjectIcon, cx } from '../components/ui'
import { dur, fmtDate, hijri, hours, num, timeLabel, today, weekStartKey, addDays } from '../lib/dates'
import { actualFor, isLate, useEnsurePlan } from '../lib/plan'
import { computeStreak } from '../lib/stats'
import { useSettings } from '../lib/settings'
import { openStart } from '../lib/ui-store'
import { dueReviews } from '../lib/reviews'
import PlannedActions from '../components/PlannedActions'
import { downloadBackup } from '../lib/backup'
import ExamsCard from '../components/ExamsCard'

function motivation(cur: number, weekMin: number, lastWeekMin: number, todayMin: number) {
  if (todayMin > 0 && cur >= 7) return `${num(cur)} أيام متتالية من الالتزام. استمر بنفس الهدوء.`
  if (todayMin > 0) return 'بداية جيدة لليوم. خطوة صغيرة كل يوم تصنع فرقًا كبيرًا.'
  if (lastWeekMin > 0 && weekMin > lastWeekMin) return 'هذا الأسبوع أفضل من سابقه حتى الآن 👌'
  if (cur > 0) return `سلسلتك ${num(cur)} يوم. جلسة قصيرة اليوم تحافظ عليها.`
  return 'ابدأ بجلسة قصيرة، أصعب خطوة هي الأولى.'
}

export default function Dashboard() {
  const st = useSettings()
  const nav = useNavigate()
  const t = today()
  const [action, setAction] = useState<PlannedSession | null>(null)

  useEnsurePlan([t])
  const data = useLiveQuery(async () => {
    const ws = weekStartKey(t)
    const [planned, subjects, weekSessions, lastWeekSessions, due, streak, totalSessions, lessonsDone, lessonsAll] = await Promise.all([
      db.planned.where('date').equals(t).toArray(),
      db.subjects.toArray(),
      db.sessions.where('date').between(ws, addDays(ws, 6), true, true).toArray(),
      db.sessions.where('date').between(addDays(ws, -7), addDays(ws, -1), true, true).toArray(),
      dueReviews(),
      computeStreak(),
      db.sessions.toArray(),
      db.lessons.where('status').anyOf('done', 'review').filter(alive).count(),
      db.lessons.filter(alive).count(),
    ])
    return { planned, subjects, weekSessions, lastWeekSessions, due, streak, totalSessions, lessonsDone, lessonsAll }
  }, [t])

  const sMap = useMemo(() => new Map((data?.subjects || []).map((s) => [s.id, s])), [data?.subjects])
  if (!data) return null

  const todaySessions = data.weekSessions.filter((s) => s.date === t)
  const todayMin = todaySessions.reduce((a, s) => a + s.focusSeconds, 0) / 60
  const weekMin = data.weekSessions.reduce((a, s) => a + s.focusSeconds, 0) / 60
  const lastWeekMin = data.lastWeekSessions.reduce((a, s) => a + s.focusSeconds, 0) / 60
  const totalMin = data.totalSessions.reduce((a, s) => a + s.focusSeconds, 0) / 60

  const plan = data.planned.filter((p) => p.status !== 'postponed' && sMap.get(p.subjectId) && alive(sMap.get(p.subjectId)!)).sort((a, b) => a.order - b.order)
  const counted = plan.filter((p) => p.status !== 'skipped')
  const plannedMin = counted.reduce((a, p) => a + p.duration, 0)
  const doneMin = counted.reduce((a, p) => a + (p.status === 'done' ? p.duration : Math.min(p.duration, actualFor(p, todaySessions))), 0)
  const dailyPct = plannedMin ? Math.round((doneMin / plannedMin) * 100) : todayMin > 0 ? 100 : 0
  const weekGoal = st.weeklyGoalHours * 60
  const weekPct = weekGoal ? Math.round((weekMin / weekGoal) * 100) : 0
  const remaining = plan.filter((p) => p.status === 'planned').length + data.due.length
  const unplanned = todaySessions.filter((s) => !s.plannedId)
  const unplannedMin = unplanned.reduce((a, s) => a + s.focusSeconds, 0) / 60
  const needBackup = data.totalSessions.length > 0 && (!st.lastBackupAt || Date.now() - st.lastBackupAt > 7 * 86400000)

  return (
    <div>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <div className="text-lg font-bold">{fmtDate(t)}</div>
          {st.showHijri && <div className="text-sm text-stone-500 dark:text-stone-400">{hijri(t)}</div>}
        </div>
        <Link to="/streak" className="flex items-center gap-1 rounded-full bg-orange-50 px-3 py-1.5 font-semibold text-orange-700 ring-1 ring-orange-200 dark:bg-orange-900/20 dark:text-orange-300 dark:ring-orange-800/50">
          <Flame size={18} /> {num(data.streak.current)}
        </Link>
      </div>

      {needBackup && (
        <Card className="mb-3 flex items-center gap-3 !bg-sky-50 !p-3 dark:!bg-sky-900/20">
          <HardDriveDownload size={20} className="shrink-0 text-sky-700 dark:text-sky-300" />
          <div className="flex-1 text-sm">{st.lastBackupAt ? 'مرّ أسبوع على آخر نسخة احتياطية.' : 'لم تأخذ نسخة احتياطية بعد.'}</div>
          <Button size="sm" variant="secondary" onClick={downloadBackup}>نسخ الآن</Button>
        </Card>
      )}

      {/* Progress summary */}
      <Card className="flex items-center gap-4">
        <ProgressRing value={dailyPct} size={92}>
          <div className="text-xl font-bold">{num(dailyPct)}٪</div>
          <div className="text-[10px] text-stone-500">اليوم</div>
        </ProgressRing>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <div className="mb-1 flex justify-between text-sm"><span className="text-stone-500">ذاكرت اليوم</span><span className="font-semibold">{dur(todayMin)}{plannedMin ? <span className="font-normal text-stone-400"> / {dur(plannedMin)}</span> : null}</span></div>
          </div>
          <div>
            <div className="mb-1 flex justify-between text-sm"><span className="text-stone-500">هدف الأسبوع</span><span className="font-semibold">{hours(weekMin)} / {num(st.weeklyGoalHours)} س</span></div>
            <ProgressBar value={weekPct} color="#e9b872" />
          </div>
          <div className="text-sm text-stone-500">المتبقي اليوم: <b className="text-stone-700 dark:text-stone-200">{num(remaining)}</b> {remaining === 1 ? 'مهمة' : 'مهام'}</div>
        </div>
      </Card>
      <p className="mt-2 px-1 text-sm text-stone-500 dark:text-stone-400">{motivation(data.streak.current, weekMin, lastWeekMin, todayMin)}</p>

      <SectionTitle action={<Link to="/schedule" className="text-sm text-brand-700 dark:text-brand-300">الجدول</Link>}>خطة اليوم</SectionTitle>
      {plan.length === 0 ? (
        data.subjects.filter(alive).length === 0 ? (
          <Empty icon="🌱" title="ابدأ بإضافة أول مادة" text="أضف موادك ثم حدّد مواعيدها في الجدول لتظهر هنا خطة كل يوم." action={<Button onClick={() => nav('/subjects?new=1')}>إضافة مادة</Button>} />
        ) : (
          <Empty icon="🗓️" title="لا توجد جلسات مخطّطة اليوم" text="يمكنك إضافة مواعيد في الجدول، أو البدء بجلسة حرة الآن." action={<div className="flex gap-2"><Button onClick={() => openStart()}>جلسة حرة</Button><Button variant="secondary" onClick={() => nav('/schedule')}>تنظيم الجدول</Button></div>} />
        )
      ) : (
        <div className="space-y-2">
          {plan.map((p) => {
            const s = sMap.get(p.subjectId)!
            const actual = actualFor(p, todaySessions)
            const late = isLate(p)
            const done = p.status === 'done'
            const skipped = p.status === 'skipped'
            return (
              <Card key={p.id} className={cx('!p-3', (done || skipped) && 'opacity-60')}>
                <div className="flex items-center gap-3">
                  <button onClick={() => nav(`/subjects/${s.id}`)}><SubjectIcon icon={s.icon} color={s.color} size={44} /></button>
                  <div className="min-w-0 flex-1" onClick={() => setAction(p)}>
                    <div className="flex items-center gap-2">
                      <span className={cx('truncate font-semibold', skipped && 'line-through')}>{s.name}</span>
                      {late && <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">متأخرة</Badge>}
                      {p.postponedFrom && !late && <Badge className="bg-stone-100 text-stone-600 dark:bg-white/10 dark:text-stone-300">مؤجلة</Badge>}
                    </div>
                    <div className="text-sm text-stone-500">{timeLabel(p.start)} · {dur(p.duration)}{actual > 0 && <> · ذاكرت <span className="font-medium text-brand-700 dark:text-brand-300">{dur(actual)}</span></>}</div>
                    {!skipped && <ProgressBar className="mt-1.5 !h-1.5" value={done ? 100 : (actual / p.duration) * 100} color={s.color} />}
                  </div>
                  {done ? (
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"><Check size={22} /></span>
                  ) : skipped ? null : (
                    <button onClick={() => openStart({ subjectId: s.id, plannedId: p.id, lessonId: p.lessonId })} aria-label={`ابدأ ${s.name}`} className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-600 text-white shadow active:scale-95">
                      <Play size={20} fill="currentColor" />
                    </button>
                  )}
                  <button onClick={() => setAction(p)} aria-label="خيارات" className="p-1 text-stone-400"><MoreHorizontal size={20} /></button>
                </div>
              </Card>
            )
          })}
        </div>
      )}
      {unplannedMin > 0 && <p className="mt-2 px-1 text-sm text-stone-500">وذاكرت خارج الخطة: {dur(unplannedMin)} ({[...new Set(unplanned.map((s) => sMap.get(s.subjectId)?.name))].filter(Boolean).join('، ')})</p>}

      <Link to="/reviews">
        <Card className="mt-4 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-xl dark:bg-amber-900/30">🔁</div>
          <div className="flex-1">
            <div className="font-semibold">مراجعة اليوم</div>
            <div className="text-sm text-stone-500">{data.due.length ? `${num(data.due.length)} ${data.due.length === 1 ? 'درس يحتاج' : 'دروس تحتاج'} إلى مراجعة` : 'لا توجد مراجعات مستحقة اليوم ✓'}</div>
          </div>
          <ChevronLeft size={20} className="text-stone-400" />
        </Card>
      </Link>

      <ExamsCard />

      <SectionTitle action={<Link to="/stats" className="text-sm text-brand-700 dark:text-brand-300">التقارير</Link>}>الملخص</SectionTitle>
      <div className="grid grid-cols-3 gap-2">
        {[
          ['إجمالي الساعات', hours(totalMin)],
          ['دروس مكتملة', `${num(data.lessonsDone)}/${num(data.lessonsAll)}`],
          ['أطول سلسلة', `${num(data.streak.longest)} يوم`],
        ].map(([l, v]) => (
          <Card key={l} className="!p-3 text-center">
            <div className="text-lg font-bold">{v}</div>
            <div className="text-xs text-stone-500">{l}</div>
          </Card>
        ))}
      </div>

      <PlannedActions p={action} subject={action ? sMap.get(action.subjectId) : undefined} onClose={() => setAction(null)} />
    </div>
  )
}
