import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { db, alive, type FileMeta } from '../db/db'
import { Button, Field, Input, Modal, Select, Textarea, toast } from './ui'

export default function FileEditModal({ file, onClose }: { file: FileMeta | null; onClose: () => void }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [tags, setTags] = useState('')
  const [folderId, setFolderId] = useState('')
  const [lessonIds, setLessonIds] = useState<string[]>([])
  const sid = file?.subjectId
  const folders = useLiveQuery(() => (sid ? db.folders.where('subjectId').equals(sid).filter(alive).toArray() : []), [sid])
  const units = useLiveQuery(() => (sid ? db.units.where('subjectId').equals(sid).filter(alive).sortBy('order') : []), [sid])
  const lessons = useLiveQuery(() => (sid ? db.lessons.where('subjectId').equals(sid).filter(alive).sortBy('order') : []), [sid])

  useEffect(() => {
    if (!file) return
    setName(file.name); setDescription(file.description); setTags(file.tags.join('، ')); setFolderId(file.folderId || ''); setLessonIds(file.lessonIds)
  }, [file])
  if (!file) return null

  const path = (id: string): string => {
    const f = folders?.find((x) => x.id === id)
    return f ? (f.parentId ? path(f.parentId) + ' › ' : '') + f.name : ''
  }
  const save = async () => {
    await db.files.update(file.id, { name: name.trim() || file.name, description, tags: tags.split(/[,،]/).map((t) => t.trim()).filter(Boolean), folderId: folderId || null, lessonIds })
    toast('تم الحفظ'); onClose()
  }
  const del = async () => {
    if (!confirm('نقل الملف إلى سلة المحذوفات؟')) return
    await db.files.update(file.id, { deletedAt: Date.now() })
    onClose()
  }
  return (
    <Modal open onClose={onClose} title="بيانات الملف" footer={<><Button variant="danger" onClick={del}><Trash2 size={16} /></Button><Button className="flex-1" onClick={save}>حفظ</Button></>}>
      <Field label="الاسم"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="الوصف"><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      <Field label="وسوم" hint="افصل بينها بفاصلة، تساعد في البحث"><Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="قواعد، مراجعة نهائية" /></Field>
      <Field label="المجلد">
        <Select value={folderId} onChange={(e) => setFolderId(e.target.value)}>
          <option value="">— المجلد الرئيسي للمادة —</option>
          {folders?.map((f) => <option key={f.id} value={f.id}>{path(f.id)}</option>)}
        </Select>
      </Field>
      <div className="mb-1 text-sm font-medium text-stone-600 dark:text-stone-300">مرتبط بالدروس</div>
      <div className="max-h-56 overflow-y-auto rounded-xl bg-white p-2 ring-1 ring-stone-200 dark:bg-ink-900 dark:ring-white/10">
        {!lessons?.length && <div className="p-2 text-sm text-stone-500">لا توجد دروس في هذه المادة.</div>}
        {units?.map((u) => {
          const ls = lessons?.filter((l) => l.unitId === u.id) || []
          if (!ls.length) return null
          return (
            <div key={u.id} className="mb-1">
              <div className="px-2 pt-1 text-xs font-semibold text-stone-500">{u.title}</div>
              {ls.map((l) => (
                <label key={l.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-stone-50 dark:hover:bg-white/5">
                  <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={lessonIds.includes(l.id)} onChange={(e) => setLessonIds(e.target.checked ? [...lessonIds, l.id] : lessonIds.filter((x) => x !== l.id))} />
                  <span className="text-sm">{l.title}</span>
                </label>
              ))}
            </div>
          )
        })}
      </div>
    </Modal>
  )
}
