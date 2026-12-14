import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { Timer, Zap } from 'lucide-react'
import { db, alive } from '../db/db'
import { Button, Chips, Field, Modal, Select, SubjectIcon, cx } from './ui'
import { closeStart, useUI } from '../lib/ui-store'
import { dur, num, timeLabel, today } from '../lib/dates'
import { findPlannedToLink, useEnsurePlan } from '../lib/plan'
import { startTimer } from '../lib/timer'
import { useSettings } from '../lib/settings'
import { dueReviews } from '../lib/reviews'

export default function StartSheet() {
  const { start } = useUI()
  const nav = useNavigate()
  const st = useSettings()
  const [subjectId, setSubjectId] = useState<string | undefined>()
  const [lessonId, setLessonId] = useState<string>('')
  const [plannedId, setPlannedId] = useState<string | null>(null)
  const [mode, setMode] = useState<'free' | 'focus'>('free')
  const [mins, setMins] = useState<number>(st.focusMinutes)

  useEffect(() => {
    if (!start) return
    setSubjectId(start.subjectId)
    setLessonId(start.lessonId || '')
    setPlannedId(start.plannedId ?? null)
    setMins(st.focusMinutes)
    if (start.subjectId && start.plannedId === undefined) findPlannedToLink(start.subjectId).then(setPlannedId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start])

  const subjects = useLiveQuery(() => db.subjects.orderBy('order').filter((s) => alive(s) && !s.archived).toArray(), [])
  useEnsurePlan(start ? [today()] : [])
  const suggestions = useLiveQuery(async () => {
    const p = (await db.planned.where('date').equals(today()).toArray()).filter((x) => x.status === 'planned').sort((a, b) => a.order - b.order)
    const r = (await dueReviews()).slice(0, 2)
    const lessons = new Map((await db.lessons.bulkGet(r.map((x) => x.lessonId))).filter(Boolean).map((l) => [l!.id, l!]))
    return { planned: p.slice(0, 3), reviews: r.map((x) => ({ ...x, lesson: lessons.get(x.lessonId)! })) }
  }, [start])
  const lessons = useLiveQuery(() => (subjectId ? db.lessons.where('subjectId').equals(subjectId).filter(alive).sortBy('order') : []), [subjectId])
  const units = useLiveQuery(() => (subjectId ? db.units.where('subjectId').equals(subjectId).filter(alive).sortBy('order') : []), [subjectId])
  const subj = useMemo(() => subjects?.find((s) => s.id === subjectId), [subjects, subjectId])
  const sMap = useMemo(() => new Map((subjects || []).map((s) => [s.id, s])), [subjects])

  const pick = async (sid: string, pid?: string | null, lid?: string | null) => {
    setSubjectId(sid)
    setLessonId(lid || '')
    setPlannedId(pid === undefined ? await findPlannedToLink(sid) : pid)
  }

  const go = () => {
    if (!subjectId) return
    startTimer({ subjectId, lessonId: lessonId || null, plannedId, mode, roundMinutes: mins })
    if (lessonId) db.lessons.get(lessonId).then((l) => { if (l && l.status === 'not_started') db.lessons.update(l.id, { status: 'in_progress', progress: Math.max(l.progress, 5) }) })
    closeStart()
    nav('/timer')
  }

  return (
    <Modal open={!!start} onClose={closeStart} title={subj ? `ابدأ: ${subj.name}` : 'ابدأ المذاكرة'}
      footer={subj ? (
        <>
          {!start?.subjectId && <Button variant="secondary" onClick={() => setSubjectId(undefined)}>رجوع</Button>}
          <Button className="flex-1" size="lg" onClick={go}>ابدأ الآن</Button>
        </>
      ) : undefined}>
      {!subj ? (
        <div>
          {!!suggestions?.planned.length && (
            <>
              <div className="mb-2 text-sm font-medium text-stone-500">من خطة اليوم</div>
              <div className="mb-4 space-y-2">
                {suggestions.planned.map((p) => {
                  const s = sMap.get(p.subjectId)
                  if (!s) return null
                  return (
                    <button key={p.id} onClick={() => pick(s.id, p.id, p.lessonId)} className="flex w-full items-center gap-3 rounded-xl bg-brand-50 p-3 text-start dark:bg-brand-900/30">
                      <SubjectIcon icon={s.icon} color={s.color} />
                      <div className="flex-1">
                        <div className="font-medium">{s.name}</div>
                        <div className="text-xs text-stone-500">{timeLabel(p.start)} · {dur(p.duration)}</div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </>
          )}
          {!!suggestions?.reviews.length && (
            <>
              <div className="mb-2 text-sm font-medium text-stone-500">مراجعة مستحقة</div>
              <div className="mb-4 space-y-2">
                {suggestions.reviews.map((r) => {
                  const s = sMap.get(r.subjectId)
                  return (
                    <button key={r.id} onClick={() => pick(r.subjectId, undefined, r.lessonId)} className="flex w-full items-center gap-3 rounded-xl bg-amber-50 p-3 text-start dark:bg-amber-900/20">
                      <span className="text-xl">🔁</span>
                      <div className="flex-1">
                        <div className="font-medium">{r.lesson?.title}</div>
                        <div className="text-xs text-stone-500">{s?.name}</div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </>
          )}
          <div className="mb-2 text-sm font-medium text-stone-500">كل المواد</div>
          {!subjects?.length && <p className="text-sm text-stone-500">أضف مادة أولًا من صفحة «موادي».</p>}
          <div className="grid grid-cols-2 gap-2">
            {subjects?.map((s) => (
              <button key={s.id} onClick={() => pick(s.id)} className="flex items-center gap-2 rounded-xl bg-white p-2.5 text-start ring-1 ring-stone-200 dark:bg-ink-900 dark:ring-white/10">
                <SubjectIcon icon={s.icon} color={s.color} size={34} />
                <span className="truncate text-sm font-medium">{s.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div>
          <Field label="الدرس (اختياري)">
            <Select value={lessonId} onChange={(e) => setLessonId(e.target.value)}>
              <option value="">— بدون تحديد درس —</option>
              {units?.map((u) => (
                <optgroup key={u.id} label={u.title}>
                  {lessons?.filter((l) => l.unitId === u.id).map((l) => (
                    <option key={l.id} value={l.id}>{l.title}{l.status === 'done' ? ' ✓' : ''}</option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
          <div className="mb-2 text-sm font-medium text-stone-600 dark:text-stone-300">طريقة المذاكرة</div>
          <div className="mb-4 grid grid-cols-2 gap-2">
            {([['free', 'مؤقت عادي', 'يحسب الوقت حتى تنهي', Timer], ['focus', 'وضع التركيز', 'جولات واستراحات', Zap]] as const).map(([k, t, d, Icon]) => (
              <button key={k} onClick={() => setMode(k)} className={cx('rounded-xl p-3 text-start ring-1 transition', mode === k ? 'bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-900/30' : 'bg-white ring-stone-200 dark:bg-ink-900 dark:ring-white/10')}>
                <Icon size={20} className="mb-1 text-brand-600" />
                <div className="font-medium">{t}</div>
                <div className="text-xs text-stone-500">{d}</div>
              </button>
            ))}
          </div>
          {mode === 'focus' && (
            <Field group label="مدة الجولة">
              <Chips options={[25, 45, 60].map((v) => ({ value: v, label: `${num(v)} دقيقة` }))} value={mins} onChange={setMins} />
            </Field>
          )}
          {plannedId && <p className="text-xs text-brand-700 dark:text-brand-300">✓ ستُحتسب هذه الجلسة ضمن خطة اليوم.</p>}
        </div>
      )}
    </Modal>
  )
}
