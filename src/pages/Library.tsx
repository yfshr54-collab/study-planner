import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Search } from 'lucide-react'
import { db, alive, type FileMeta } from '../db/db'
import { Card, Empty, Input, PageHeader, SectionTitle, SubjectIcon, Button } from '../components/ui'
import LibraryBrowser, { FileRow } from '../components/LibraryBrowser'
import FileEditModal from '../components/FileEditModal'
import { fileSize, num } from '../lib/dates'
import { useNavigate } from 'react-router-dom'

export default function Library() {
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const sid = params.get('s')
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<FileMeta | null>(null)
  const data = useLiveQuery(async () => {
    const subjects = await db.subjects.orderBy('order').filter(alive).toArray()
    const files = await db.files.filter(alive).reverse().sortBy('createdAt')
    const lessons = new Map((await db.lessons.toArray()).map((l) => [l.id, l.title]))
    return { subjects, files, lessons }
  }, [])
  const subject = data?.subjects.find((s) => s.id === sid)

  if (subject) {
    return (
      <div>
        <PageHeader back="/library" title={<span className="flex items-center gap-2"><SubjectIcon icon={subject.icon} color={subject.color} size={32} /> {subject.name}</span>} subtitle="مكتبة المادة" />
        <LibraryBrowser subjectId={subject.id} />
      </div>
    )
  }
  if (!data) return null
  const sName = new Map(data.subjects.map((s) => [s.id, s.name]))
  const s = q.trim().toLowerCase()
  const results = s ? data.files.filter((f) => [f.name, f.description, f.tags.join(' '), sName.get(f.subjectId), ...f.lessonIds.map((l) => data.lessons.get(l))].join(' ').toLowerCase().includes(s)) : []
  const totalSize = data.files.reduce((a, f) => a + f.size, 0)

  return (
    <div>
      <PageHeader title="مكتبتي" subtitle={`${num(data.files.length)} ملف · ${fileSize(totalSize)}`} />
      <div className="relative mb-4">
        <Search size={18} className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في كل الملفات" className="!pr-10" />
      </div>
      {s ? (
        results.length ? <Card className="!p-0 divide-y divide-stone-100 dark:divide-white/5">{results.map((f) => <FileRow key={f.id} f={f} sub={sName.get(f.subjectId)} onMore={() => setEdit(f)} />)}</Card> : <Empty icon="🔍" title="لا توجد نتائج" />
      ) : (
        <>
          {!data.subjects.length && <Empty icon="📚" title="أضف مادة أولًا" text="لكل مادة مكتبة مستقلة لملفاتها وملخصاتها." action={<Button onClick={() => nav('/subjects?new=1')}>إضافة مادة</Button>} />}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {data.subjects.map((sub) => {
              const fs = data.files.filter((f) => f.subjectId === sub.id)
              return (
                <Card key={sub.id} onClick={() => setParams({ s: sub.id })} className="!p-3">
                  <SubjectIcon icon={sub.icon} color={sub.color} size={40} />
                  <div className="mt-2 truncate font-semibold">{sub.name}</div>
                  <div className="text-xs text-stone-500">{num(fs.length)} ملف</div>
                </Card>
              )
            })}
          </div>
          {data.files.length > 0 && (
            <>
              <SectionTitle>أُضيفت مؤخرًا</SectionTitle>
              <Card className="!p-0 divide-y divide-stone-100 dark:divide-white/5">
                {data.files.slice(0, 8).map((f) => <FileRow key={f.id} f={f} sub={sName.get(f.subjectId)} onMore={() => setEdit(f)} />)}
              </Card>
            </>
          )}
        </>
      )}
      <FileEditModal file={edit} onClose={() => setEdit(null)} />
    </div>
  )
}
