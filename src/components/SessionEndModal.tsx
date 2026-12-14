import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, alive } from '../db/db'
import { Button, Field, Modal, Select, Textarea, cx, toast } from './ui'
import { showEnded, useUI } from '../lib/ui-store'
import { clock, dur } from '../lib/dates'
import { setLessonProgress, setLessonStatus } from '../lib/lessons'

export function Stars({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const labels = ['', 'ضعيف', 'مقبول', 'جيد', 'جيد جدًا', 'ممتاز']
  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" onClick={() => onChange(i === value ? 0 : i)} className={cx('text-2xl transition', i <= value ? 'opacity-100' : 'opacity-25 grayscale')}>⭐</button>
      ))}
      <span className="ms-2 text-sm text-stone-500">{labels[value]}</span>
    </div>
  )
}

export default function SessionEndModal() {
  const { ended } = useUI()
  const [notes, setNotes] = useState('')
  const [lessonId, setLessonId] = useState('')
  const [progress, setProgress] = useState(0)
  const [completed, setCompleted] = useState(false)
  const [understanding, setUnderstanding] = useState(0)

  const lessons = useLiveQuery(() => (ended ? db.lessons.where('subjectId').equals(ended.subjectId).filter(alive).sortBy('order') : []), [ended?.subjectId])
  const lesson = lessons?.find((l) => l.id === lessonId)

  useEffect(() => {
    if (!ended) return
    setNotes('')
    setLessonId(ended.lessonId || '')
    setCompleted(false)
  }, [ended])
  useEffect(() => {
    if (lesson) {
      setProgress(lesson.progress)
      setUnderstanding(lesson.understanding || 0)
      setCompleted(lesson.status === 'done')
    }
  }, [lesson?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!ended) return null
  const tooShort = ended.focusSeconds < 30

  const save = async () => {
    if (!tooShort) {
      await db.sessions.update(ended.id, { notes, lessonId: lessonId || null })
      if (lesson) {
        if (completed && lesson.status !== 'done') await setLessonStatus(lesson, 'done')
        else if (!completed && progress !== lesson.progress) await setLessonProgress(lesson, progress)
        if (understanding !== lesson.understanding) await db.lessons.update(lesson.id, { understanding })
      }
      toast('تم حفظ الجلسة ✓')
    }
    showEnded(null)
  }

  return (
    <Modal open onClose={save} title={tooShort ? 'الجلسة قصيرة' : 'انتهت الجلسة 👏'} footer={<Button className="flex-1" onClick={save}>{tooShort ? 'حسنًا' : 'حفظ'}</Button>}>
      {tooShort ? (
        <p className="text-stone-600">الجلسة أقل من نصف دقيقة، لذلك لم تُسجَّل.</p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl bg-brand-50 p-3 dark:bg-brand-900/30">
              <div className="text-xs text-stone-500">وقت التركيز الفعلي</div>
              <div className="tabular text-2xl font-bold text-brand-700 dark:text-brand-200">{clock(ended.focusSeconds)}</div>
            </div>
            <div className="rounded-xl bg-stone-100 p-3 dark:bg-white/5">
              <div className="text-xs text-stone-500">توقف واستراحات</div>
              <div className="tabular text-2xl font-bold text-stone-600 dark:text-stone-300">{dur(ended.pauseSeconds / 60)}</div>
            </div>
          </div>
          <Field label="الدرس الذي ذاكرته">
            <Select value={lessonId} onChange={(e) => setLessonId(e.target.value)}>
              <option value="">— بدون —</option>
              {lessons?.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </Select>
          </Field>
          {lesson && (
            <>
              <label className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 dark:bg-emerald-900/20">
                <input type="checkbox" className="h-5 w-5 accent-emerald-600" checked={completed} onChange={(e) => setCompleted(e.target.checked)} />
                <span className="font-medium">أكملت هذا الدرس</span>
                <span className="text-xs text-stone-500">(ستُجدول مراجعاته تلقائيًا)</span>
              </label>
              {!completed && (
                <Field label={`نسبة الإنجاز: ${progress}%`}>
                  <input type="range" min={0} max={100} step={5} value={progress} onChange={(e) => setProgress(+e.target.value)} className="w-full accent-brand-600" />
                </Field>
              )}
              <Field label="مستوى فهمي للدرس"><Stars value={understanding} onChange={setUnderstanding} /></Field>
            </>
          )}
          <Field label="ملاحظات الجلسة"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ماذا تعلّمت؟ ما الذي تحتاج لمراجعته؟" /></Field>
        </>
      )}
    </Modal>
  )
}
