import { useState } from 'react'
import type { PlannedSession, Subject } from '../db/db'
import { db } from '../db/db'
import { Button, Field, Input, Modal, toast } from './ui'
import { addDays, addMinutesHHMM, nowMinutes, pad, today } from '../lib/dates'
import { postpone, removePlannedForDay } from '../lib/plan'
import { openStart } from '../lib/ui-store'

export default function PlannedActions({ p, subject, onClose }: { p: PlannedSession | null; subject?: Subject; onClose: () => void }) {
  const [custom, setCustom] = useState(false)
  const [date, setDate] = useState(today())
  const [time, setTime] = useState('')
  const [duration, setDuration] = useState(0)
  if (!p) return null
  const nowHHMM = () => { const m = nowMinutes(); return `${pad(Math.floor(m / 60))}:${pad(m % 60)}` }
  const act = async (fn: () => Promise<unknown>, msg: string) => { await fn(); toast(msg); setCustom(false); onClose() }

  return (
    <Modal open onClose={() => { setCustom(false); onClose() }} title={`${subject?.icon || ''} ${subject?.name || ''}`}>
      {!custom ? (
        <div className="space-y-2">
          {p.status === 'planned' && <Button className="w-full" onClick={() => { onClose(); openStart({ subjectId: p.subjectId, plannedId: p.id, lessonId: p.lessonId }) }}>ابدأ الآن</Button>}
          {p.status === 'planned' && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => act(() => postpone(p, p.date, addMinutesHHMM(p.date === today() ? nowHHMM() : p.start, 60)), 'تم التأجيل ساعة')}>أجّل ساعة</Button>
              <Button variant="secondary" onClick={() => act(() => postpone(p, addDays(p.date, 1), p.start), 'تم التأجيل إلى الغد')}>أجّل للغد</Button>
            </div>
          )}
          <Button variant="secondary" className="w-full" onClick={() => { setDate(p.date); setTime(p.start); setDuration(p.duration); setCustom(true) }}>{p.status === 'planned' ? 'إعادة جدولة / تعديل' : 'تعديل'}</Button>
          {p.status === 'planned' ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="soft" onClick={() => act(() => db.planned.update(p.id, { status: 'done' }), 'تم التعليم كمنجزة')}>تعليم كمنجزة</Button>
              <Button variant="ghost" onClick={() => act(() => db.planned.update(p.id, { status: 'skipped' }), 'تم التخطي')}>تخطي اليوم</Button>
            </div>
          ) : (
            <Button variant="soft" className="w-full" onClick={() => act(() => db.planned.update(p.id, { status: 'planned' }), 'أُعيدت إلى الخطة')}>إعادة إلى الخطة</Button>
          )}
          <Button variant="danger" className="w-full" onClick={() => act(() => removePlannedForDay(p), 'حُذفت من هذا اليوم')}>حذف من هذا اليوم فقط</Button>
        </div>
      ) : (
        <div>
          <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="وقت البداية"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
          <Field label="المدة (دقيقة)"><Input type="number" min={5} step={5} value={duration} onChange={(e) => setDuration(+e.target.value)} /></Field>
          <Button className="w-full" onClick={() => act(async () => {
            if (date !== p.date && p.status === 'planned') await postpone({ ...p, duration }, date, time)
            else await db.planned.update(p.id, { date, start: time, duration, custom: 1, order: +time.slice(0, 2) * 60 + +time.slice(3) })
          }, 'تم الحفظ')}>حفظ</Button>
        </div>
      )}
    </Modal>
  )
}
