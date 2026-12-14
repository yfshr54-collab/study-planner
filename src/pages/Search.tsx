import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Search as SearchIcon } from 'lucide-react'
import { db, alive } from '../db/db'
import { Card, Input, PageHeader, SectionTitle, SubjectIcon } from '../components/ui'
import { FileRow } from '../components/LibraryBrowser'
import { dur, fmtDate } from '../lib/dates'

export default function Search() {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const s = q.trim().toLowerCase()
  const res = useLiveQuery(async () => {
    if (s.length < 2) return null
    const has = (...x: (string | undefined)[]) => x.join(' ').toLowerCase().includes(s)
    const subjects = (await db.subjects.toArray()).filter(alive)
    const sName = new Map(subjects.map((x) => [x.id, x.name]))
    return {
      sName,
      subjects: subjects.filter((x) => has(x.name, x.description, x.goal)),
      lessons: (await db.lessons.filter((l) => alive(l) && has(l.title, l.notes)).limit(30).toArray()),
      files: (await db.files.filter((f) => alive(f) && has(f.name, f.description, f.tags.join(' '))).limit(30).toArray()),
      sessions: (await db.sessions.filter((x) => has(x.notes)).limit(20).toArray()),
    }
  }, [s])
  const empty = res && !res.subjects.length && !res.lessons.length && !res.files.length && !res.sessions.length
  return (
    <div>
      <PageHeader title="البحث" />
      <div className="relative">
        <SearchIcon size={18} className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400" />
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في المواد والدروس والملاحظات والملفات" className="!pr-10" />
      </div>
      {empty && <p className="mt-6 text-center text-stone-500">لا توجد نتائج</p>}
      {res && res.subjects.length > 0 && <><SectionTitle>المواد</SectionTitle><div className="space-y-2">{res.subjects.map((x) => <Card key={x.id} onClick={() => nav(`/subjects/${x.id}`)} className="flex items-center gap-3 !p-3"><SubjectIcon icon={x.icon} color={x.color} size={34} />{x.name}</Card>)}</div></>}
      {res && res.lessons.length > 0 && <><SectionTitle>الدروس والملاحظات</SectionTitle><div className="space-y-2">{res.lessons.map((l) => (
        <Card key={l.id} onClick={() => nav(`/lessons/${l.id}`)} className="!p-3"><div className="font-medium">{l.title}</div><div className="truncate text-xs text-stone-500">{res.sName.get(l.subjectId)}{l.notes ? ' · ' + l.notes : ''}</div></Card>
      ))}</div></>}
      {res && res.files.length > 0 && <><SectionTitle>الملفات</SectionTitle><Card className="!p-0 divide-y divide-stone-100 dark:divide-white/5">{res.files.map((f) => <FileRow key={f.id} f={f} sub={res.sName.get(f.subjectId)} />)}</Card></>}
      {res && res.sessions.length > 0 && <><SectionTitle>ملاحظات الجلسات</SectionTitle><div className="space-y-2">{res.sessions.map((x) => (
        <Card key={x.id} className="!p-3"><div className="text-xs text-stone-500">{res.sName.get(x.subjectId)} · {fmtDate(x.date, { day: 'numeric', month: 'short' })} · {dur(x.focusSeconds / 60)}</div><p className="mt-1 whitespace-pre-wrap text-sm">{x.notes}</p></Card>
      ))}</div></>}
    </div>
  )
}
