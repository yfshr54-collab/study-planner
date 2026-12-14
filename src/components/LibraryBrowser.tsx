import { useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, ChevronLeft, Folder as FolderIcon, FolderPlus, MoreVertical, Pencil, Search, Trash2, Upload } from 'lucide-react'
import { db, alive, uid, type FileMeta, type Folder } from '../db/db'
import { Button, Card, Empty, IconBtn, Input, Modal, Segmented, cx, toast } from './ui'
import FileThumb from './FileThumb'
import FileEditModal from './FileEditModal'
import { addFiles, isImage, isPdf } from '../lib/files'
import { fileSize, fmtDate, num, dayKey } from '../lib/dates'

type Filter = 'all' | 'pdf' | 'image'

export function FileRow({ f, onMore, sub }: { f: FileMeta; onMore?: () => void; sub?: string }) {
  const nav = useNavigate()
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <button className="flex min-w-0 flex-1 items-center gap-3 text-start" onClick={() => nav(`/file/${f.id}`)}>
        <FileThumb f={f} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{f.name}</div>
          <div className="truncate text-xs text-stone-500">{sub ? sub + ' · ' : ''}{f.description || `${fileSize(f.size)} · ${fmtDate(dayKey(new Date(f.createdAt)), { day: 'numeric', month: 'short' })}`}</div>
        </div>
      </button>
      {f.lessonIds.length > 0 && <span className="shrink-0 rounded-full bg-brand-50 px-2 text-xs text-brand-700 dark:bg-brand-900/40 dark:text-brand-200">🔗 {num(f.lessonIds.length)}</span>}
      {onMore && <IconBtn label="خيارات الملف" onClick={onMore}><MoreVertical size={18} /></IconBtn>}
    </div>
  )
}

export default function LibraryBrowser({ subjectId }: { subjectId: string }) {
  const [params, setParams] = useSearchParams()
  const folderId = params.get('f') || null
  const setFolder = (f: string | null) => {
    const p = new URLSearchParams(params)
    if (f) p.set('f', f)
    else p.delete('f')
    setParams(p)
  }
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<FileMeta | null>(null)
  const [folderModal, setFolderModal] = useState<Folder | 'new' | null>(null)
  const [folderName, setFolderName] = useState('')
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const camInput = useRef<HTMLInputElement>(null)

  const folders = useLiveQuery(() => db.folders.where('subjectId').equals(subjectId).filter(alive).toArray(), [subjectId])
  const files = useLiveQuery(() => db.files.where('subjectId').equals(subjectId).filter(alive).reverse().sortBy('createdAt'), [subjectId])
  const lessonNames = useLiveQuery(async () => new Map((await db.lessons.where('subjectId').equals(subjectId).toArray()).map((l) => [l.id, l.title])), [subjectId])

  const crumbs = useMemo(() => {
    const out: Folder[] = []
    let cur = folders?.find((f) => f.id === folderId)
    while (cur) { out.unshift(cur); cur = folders?.find((f) => f.id === cur!.parentId) }
    return out
  }, [folders, folderId])

  const match = (f: FileMeta) => {
    if (filter === 'pdf' && !isPdf(f)) return false
    if (filter === 'image' && !isImage(f)) return false
    if (!q.trim()) return true
    const s = q.trim().toLowerCase()
    const lessons = f.lessonIds.map((id) => lessonNames?.get(id) || '').join(' ')
    return [f.name, f.description, f.tags.join(' '), lessons].join(' ').toLowerCase().includes(s)
  }
  const searching = !!q.trim()
  const subFolders = searching ? [] : (folders || []).filter((f) => f.parentId === folderId).sort((a, b) => a.name.localeCompare(b.name, 'ar'))
  const shown = (files || []).filter((f) => (searching ? true : f.folderId === folderId) && match(f))
  const countIn = (fid: string): number => (files || []).filter((f) => f.folderId === fid).length + (folders || []).filter((x) => x.parentId === fid).reduce((a, x) => a + countIn(x.id), 0)

  const upload = async (fl: FileList | null) => {
    if (!fl?.length) return
    setBusy(true)
    try {
      await addFiles(fl, { subjectId, folderId })
      toast(fl.length > 1 ? `أُضيف ${fl.length} ملفات ✓` : 'أُضيف الملف ✓')
    } catch (e) {
      toast('تعذّر حفظ الملف: ' + (e as Error).message)
    } finally { setBusy(false) }
  }
  const saveFolder = async () => {
    if (!folderName.trim()) return
    if (folderModal === 'new') await db.folders.add({ id: uid(), subjectId, parentId: folderId, name: folderName.trim() })
    else if (folderModal) await db.folders.update(folderModal.id, { name: folderName.trim() })
    setFolderModal(null)
  }
  const deleteFolder = async (f: Folder) => {
    if (!confirm(`حذف المجلد «${f.name}»؟ ستنتقل ملفاته إلى المجلد الأعلى.`)) return
    await db.files.where('folderId').equals(f.id).modify({ folderId: f.parentId })
    await db.folders.where('parentId').equals(f.id).modify({ parentId: f.parentId })
    await db.folders.delete(f.id)
    setFolderModal(null)
  }

  return (
    <div>
      <div className="relative mb-3">
        <Search size={18} className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الوصف أو الوسم أو الدرس" className="!pr-10" />
      </div>
      <div className="mb-3 flex items-center gap-2">
        <div className="flex-1"><Segmented<Filter> value={filter} onChange={setFilter} options={[{ value: 'all', label: 'الكل' }, { value: 'pdf', label: 'PDF' }, { value: 'image', label: 'صور' }]} /></div>
        <IconBtn label="مجلد جديد" onClick={() => { setFolderName(''); setFolderModal('new') }}><FolderPlus size={20} /></IconBtn>
        <IconBtn label="تصوير" onClick={() => camInput.current?.click()}><Camera size={20} /></IconBtn>
        <Button size="sm" onClick={() => fileInput.current?.click()} disabled={busy}><Upload size={16} /> {busy ? '...' : 'رفع'}</Button>
      </div>
      <input ref={fileInput} type="file" multiple accept="application/pdf,image/*" hidden onChange={(e) => { upload(e.target.files); e.target.value = '' }} />
      <input ref={camInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { upload(e.target.files); e.target.value = '' }} />

      {!searching && (
        <div className="mb-2 flex flex-wrap items-center gap-1 text-sm">
          <button onClick={() => setFolder(null)} className={cx('rounded-lg px-2 py-1', !folderId ? 'font-semibold' : 'text-brand-700 dark:text-brand-300')}>الكل</button>
          {crumbs.map((c) => (
            <span key={c.id} className="flex items-center gap-1">
              <ChevronLeft size={14} className="text-stone-400" />
              <button onClick={() => setFolder(c.id)} className={cx('rounded-lg px-2 py-1', c.id === folderId ? 'font-semibold' : 'text-brand-700 dark:text-brand-300')}>{c.name}</button>
            </span>
          ))}
          {folderId && crumbs.length > 0 && (
            <IconBtn label="تعديل المجلد" className="!h-7 !w-7" onClick={() => { const f = crumbs[crumbs.length - 1]; setFolderName(f.name); setFolderModal(f) }}><Pencil size={14} /></IconBtn>
          )}
        </div>
      )}

      {subFolders.length > 0 && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {subFolders.map((f) => (
            <Card key={f.id} className="flex items-center gap-2 !p-3" onClick={() => setFolder(f.id)}>
              <FolderIcon size={22} className="text-amber-500" fill="currentColor" fillOpacity={0.25} />
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{f.name}</div><div className="text-xs text-stone-500">{num(countIn(f.id))} عنصر</div></div>
            </Card>
          ))}
        </div>
      )}

      {shown.length > 0 ? (
        <Card className="!p-0 divide-y divide-stone-100 dark:divide-white/5">
          {shown.map((f) => <FileRow key={f.id} f={f} onMore={() => setEdit(f)} sub={searching && f.folderId ? folders?.find((x) => x.id === f.folderId)?.name : undefined} />)}
        </Card>
      ) : subFolders.length === 0 && (
        searching ? <Empty icon="🔍" title="لا توجد نتائج" /> : <Empty icon="🗂️" title="لا توجد ملفات هنا" text="ارفع ملخصات PDF أو صور الشرح والملاحظات، ونظّمها في مجلدات واربطها بالدروس." action={<Button onClick={() => fileInput.current?.click()}><Upload size={16} /> رفع ملف</Button>} />
      )}

      <FileEditModal file={edit} onClose={() => setEdit(null)} />
      <Modal open={!!folderModal} onClose={() => setFolderModal(null)} title={folderModal === 'new' ? 'مجلد جديد' : 'تعديل المجلد'}
        footer={<>{folderModal && folderModal !== 'new' && <Button variant="danger" onClick={() => deleteFolder(folderModal)}><Trash2 size={16} /></Button>}<Button className="flex-1" onClick={saveFolder}>حفظ</Button></>}>
        <Input autoFocus value={folderName} onChange={(e) => setFolderName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveFolder()} placeholder="اسم المجلد" />
      </Modal>
    </div>
  )
}
