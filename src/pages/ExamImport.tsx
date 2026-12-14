import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, ImagePlus, Plus, ScanText, Trash2, WifiOff } from 'lucide-react'
import { db, uid, alive, type Exam, type ExamDifficulty } from '../db/db'
import { Button, Card, Input, Modal, PageHeader, ProgressBar, Select, cx, toast } from '../components/ui'
import { fmtDate, num, timeLabel } from '../lib/dates'
import { type OcrWord, type ParsedTable } from '../lib/examParse'
import { binarize, contentBox, toGray, type Rect } from '../lib/ocrGrid'
import { readTimetable, type Recognize } from '../lib/ocrRead'
import type Tesseract from 'tesseract.js'
import { DEFAULT_HOURS, DIFFICULTY_LABEL } from '../lib/exams'

interface Row {
  key: string
  include: boolean
  title: string
  date: string
  time: string
  difficulty: ExamDifficulty
  source: string
  duplicate: boolean
}

const STATUS_AR: Record<string, string> = {
  'loading tesseract core': 'تحميل محرك القراءة',
  'initializing tesseract': 'تجهيز المحرك',
  'loading language traineddata': 'تحميل بيانات اللغة',
  'loading language traineddata (from cache)': 'تحميل بيانات اللغة',
  'initializing api': 'تجهيز القراءة',
  reading: 'قراءة الجدول',
}

/** Decode, crop dark margins, scale so the content is ~1800px wide, binarize. */
async function prepareInk(file: File) {
  const bmp = await createImageBitmap(file)
  try {
    // working copy to find the content (screenshots of photos have black bars)
    const ws = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const c0 = document.createElement('canvas')
    c0.width = Math.max(1, Math.round(bmp.width * ws))
    c0.height = Math.max(1, Math.round(bmp.height * ws))
    const x0 = c0.getContext('2d', { willReadFrequently: true })!
    x0.drawImage(bmp, 0, 0, c0.width, c0.height)
    const g0 = toGray(x0.getImageData(0, 0, c0.width, c0.height).data, c0.width, c0.height)
    const box = contentBox(g0, c0.width, c0.height)
    const src = { x: box.x / ws, y: box.y / ws, w: box.w / ws, h: box.h / ws }
    const scale = Math.min(2.5, Math.max(0.4, 1800 / Math.max(src.w, src.h * 0.8)))
    const w = Math.round(src.w * scale)
    const h = Math.round(src.h * scale)
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.imageSmoothingQuality = 'high'
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bmp, src.x, src.y, src.w, src.h, 0, 0, w, h)
    const gray = toGray(ctx.getImageData(0, 0, w, h).data, w, h)
    return { ink: binarize(gray, w, h, 31, 12), width: w, height: h }
  } finally {
    bmp.close?.()
  }
}

/** Black-on-white canvas of the whole page or of one cell (with a white margin: OCR reads edges badly). */
function inkCanvas(ink: Uint8Array, W: number, H: number, r: Rect | null, pad = 12) {
  const rr = r || { x: 0, y: 0, w: W, h: H }
  const p = r ? pad : 0
  const c = document.createElement('canvas')
  c.width = rr.w + 2 * p
  c.height = rr.h + 2 * p
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(c.width, c.height)
  img.data.fill(255)
  for (let y = 0; y < rr.h; y++) {
    for (let x = 0; x < rr.w; x++) {
      if (!ink[(rr.y + y) * W + rr.x + x]) continue
      const i = ((y + p) * c.width + x + p) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 0
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

/**
 * OCR on the device: Arabic+English for the names, Persian for ٠١٢٣ digits (it reads them far better),
 * cell by cell for ruled tables. Engine files come from ./ocr (cached after the first use).
 */
async function runOcr(file: File, onProgress: (status: string, p: number) => void) {
  const { createWorker } = await import('tesseract.js')
  const base = (p: string) => new URL(p, document.baseURI).href
  let reading = false
  const opts = {
    workerPath: base('./ocr/worker.min.js'),
    corePath: base('./ocr/core/'),
    langPath: base('./ocr/lang'),
    gzip: true,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => { if (!reading) onProgress(m.status, m.progress) },
  }
  const prep = prepareInk(file)
  const main = await createWorker(['ara', 'eng'], 1, opts)
  const digits = await createWorker(['fas'], 1, opts)
  const engine = (w: Tesseract.Worker): Recognize => {
    let psm = ''
    return async (img, p) => {
      if (p !== psm) { await w.setParameters({ tessedit_pageseg_mode: p as never }); psm = p }
      const { data } = await w.recognize(img as HTMLCanvasElement, {}, { text: true, blocks: true })
      const words: OcrWord[] = (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((pp) => pp.lines.flatMap((l) => l.words)))
      return { text: data.text, words }
    }
  }
  try {
    const { ink, width, height } = await prep
    reading = true
    onProgress('reading', 0)
    return await readTimetable({
      ink, width, height,
      main: engine(main),
      digits: engine(digits),
      makeImage: (r) => inkCanvas(ink, width, height, r),
      onProgress: (d, t) => onProgress('reading', d / t),
    })
  } finally {
    await Promise.all([main.terminate(), digits.terminate()])
  }
}

export default function ExamImport() {
  const nav = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const camRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [prog, setProg] = useState<{ status: string; p: number } | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [table, setTable] = useState<ParsedTable | null>(null)
  const [col, setCol] = useState<number | 'all'>(0)
  const [rows, setRows] = useState<Row[]>([])
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const existing = useLiveQuery(() => db.exams.filter((e) => !e.deletedAt).toArray(), [])
  const subjects = useLiveQuery(() => db.subjects.filter(alive).toArray(), [])

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const pick = (f: File | undefined) => {
    if (!f) return
    if (!f.type.startsWith('image/')) return toast('اختر صورة')
    setFile(f)
    setPreview(URL.createObjectURL(f))
    setText(null)
    setTable(null)
    setRows([])
    setError(null)
  }

  /** Review rows for one column of subjects (a department), or all of them. */
  const rowsFor = (t: ParsedTable, c: number | 'all'): Row[] => {
    const make = (title: string, date: string, time: string, source: string): Row => {
      const dup = isDup(title, date)
      return { key: uid(), include: !!date && !!title && !dup, title, date, time, difficulty: 2, source, duplicate: dup }
    }
    if (c === 'all') return t.rows.flatMap((r) => r.cols.filter(Boolean).map((name) => make(name, r.date, r.time, r.source)))
    return t.rows.map((r) => make(r.cols[c] || '', r.date, r.time, r.source))
  }
  const chooseCol = (c: number | 'all') => {
    if (!table) return
    setCol(c)
    setRows(rowsFor(table, c))
  }

  const isDup = (title: string, date: string) => !!existing?.some((e) => e.date === date && e.title.trim() === title.trim())

  const read = async () => {
    if (!file) return
    setBusy(true)
    setError(null)
    setProg({ status: 'loading tesseract core', p: 0 })
    try {
      const { table: t, text: raw } = await runOcr(file, (status, p) => setProg({ status, p }))
      setText(raw)
      setTable(t)
      setCol(0)
      setRows(rowsFor(t, 0))
      if (!t.rows.length) toast('لم أتعرف على امتحانات؛ أضفها يدويًا أو جرّب صورة أوضح')
    } catch (e) {
      console.error(e)
      setError(navigator.onLine ? 'تعذّرت قراءة الصورة. جرّب صورة أخرى.' : 'محرك القراءة يحتاج اتصالًا بالإنترنت في أول استخدام فقط لتنزيله، ثم يعمل دون إنترنت.')
    } finally {
      setBusy(false)
      setProg(null)
    }
  }

  const update = (key: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p, ...('title' in p || 'date' in p ? { duplicate: isDup(p.title ?? r.title, p.date ?? r.date) } : {}) } : r)))
  const addRow = () => setRows((rs) => [...rs, { key: uid(), include: true, title: '', date: '', time: '', difficulty: 2, source: '', duplicate: false }])
  const chosen = rows.filter((r) => r.include)
  const invalid = chosen.filter((r) => !r.title.trim() || !r.date)

  const askSave = () => {
    if (!chosen.length) return toast('لم تختر أي امتحان')
    if (invalid.length) return toast('أكمل اسم المادة والتاريخ لكل صف مختار')
    setConfirmOpen(true)
  }
  const save = async () => {
    const now = Date.now()
    const list: Exam[] = chosen.map((r, i) => {
      const match = subjects?.find((s) => s.name.trim() === r.title.trim())
      return { id: uid(), title: r.title.trim(), subjectId: match?.id || null, date: r.date, time: r.time || null, difficulty: r.difficulty, hours: DEFAULT_HOURS[r.difficulty], readiness: 0, notes: '', createdAt: now + i }
    })
    await db.exams.bulkAdd(list)
    toast(`تم حفظ ${num(list.length)} امتحان`)
    nav('/exams', { replace: true })
  }

  const pct = prog ? Math.round(prog.p * 100) : 0

  return (
    <div>
      <PageHeader back="/exams" title="استيراد جدول الامتحانات" subtitle="قراءة الصورة تتم على جهازك، دون أي خدمة خارجية" />

      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />

      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy}><ImagePlus size={18} /> من المعرض</Button>
        <Button variant="secondary" onClick={() => camRef.current?.click()} disabled={busy}><Camera size={18} /> تصوير</Button>
      </div>

      {preview ? (
        <Card className="mt-3 !p-2">
          <img src={preview} alt="صورة الجدول" className="max-h-72 w-full rounded-xl object-contain" />
          <Button className="mt-2 w-full" onClick={read} disabled={busy}><ScanText size={18} /> {text === null ? 'اقرأ الجدول' : 'إعادة القراءة'}</Button>
          {prog && (
            <div className="mt-2">
              <div className="mb-1 flex justify-between text-xs text-stone-500"><span>{STATUS_AR[prog.status] || 'جارٍ العمل'}…</span><span>{num(pct)}٪</span></div>
              <ProgressBar value={pct} />
            </div>
          )}
          {error && <p className="mt-2 flex items-center gap-1.5 text-sm text-rose-700 dark:text-rose-300"><WifiOff size={16} /> {error}</p>}
        </Card>
      ) : (
        <Card className="mt-3 text-sm text-stone-600 dark:text-stone-300">
          <p className="mb-1 font-semibold">نصائح لقراءة أدق</p>
          <ul className="list-inside list-disc space-y-0.5">
            <li>صوّر الجدول مستقيمًا وفي إضاءة جيدة، وقرّب حتى يملأ الصورة.</li>
            <li>لقطة الشاشة (Screenshot) لجدول منشور تعطي أفضل نتيجة.</li>
            <li>ستراجع كل البيانات وتعدّلها قبل الحفظ؛ لا يُحفظ شيء دون تأكيدك.</li>
            <li>لو صوّرت من شاشة فيها حواف سوداء، لا مشكلة؛ تُقص تلقائيًا.</li>
            <li>في أول استخدام يُنزَّل محرك القراءة (نحو ٩ م.ب) مرة واحدة، ثم يعمل دون إنترنت. القراءة نفسها قد تستغرق نصف دقيقة على الهاتف.</li>
          </ul>
        </Card>
      )}

      {text !== null && (
        <>
          {table && table.columns.length >= 2 && (
            <Card className="mt-5 !p-3">
              <div className="mb-1 font-semibold">في الجدول {num(table.columns.length)} أعمدة للمواد</div>
              <p className="mb-2 text-sm text-stone-500">غالبًا لكل شعبة أو قسم عمود. اختر عمودك:</p>
              <div className="space-y-1.5">
                {table.columns.map((c, i) => (
                  <button key={i} type="button" onClick={() => chooseCol(i)} className={cx('flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start ring-1', col === i ? 'bg-brand-50 ring-brand-500 dark:bg-brand-900/40' : 'ring-stone-200 dark:ring-white/10')}>
                    <span className={cx('h-4 w-4 shrink-0 rounded-full border-2', col === i ? 'border-brand-600 bg-brand-600' : 'border-stone-300')} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{c.label || `العمود ${num(i + 1)}`}</span>
                      {c.sample && <span className="block truncate text-xs text-stone-500">مثل: {c.sample}</span>}
                    </span>
                  </button>
                ))}
                <button type="button" onClick={() => chooseCol('all')} className={cx('flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start ring-1', col === 'all' ? 'bg-brand-50 ring-brand-500 dark:bg-brand-900/40' : 'ring-stone-200 dark:ring-white/10')}>
                  <span className={cx('h-4 w-4 shrink-0 rounded-full border-2', col === 'all' ? 'border-brand-600 bg-brand-600' : 'border-stone-300')} />
                  <span className="font-medium">كل الأعمدة</span>
                </button>
              </div>
            </Card>
          )}
          <div className="mb-2 mt-5 flex items-center justify-between">
            <h2 className="font-semibold">راجع البيانات المستخرجة</h2>
            <span className="text-xs text-stone-500">{num(chosen.length)} محدد</span>
          </div>
          <div className="space-y-2">
            {rows.map((r) => (
              <Card key={r.key} className={cx('!p-3', !r.include && 'opacity-55')}>
                <div className="flex items-center gap-2">
                  <input type="checkbox" aria-label="تضمين" checked={r.include} onChange={(e) => update(r.key, { include: e.target.checked })} className="h-5 w-5 accent-brand-600" />
                  <Input aria-label="المادة" value={r.title} placeholder="اسم المادة" onChange={(e) => update(r.key, { title: e.target.value })} className="min-w-0 !py-1.5" />
                  <button aria-label="حذف الصف" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="p-1.5 text-stone-400"><Trash2 size={18} /></button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 ps-7">
                  <Input aria-label="التاريخ" type="date" value={r.date} onChange={(e) => update(r.key, { date: e.target.value })} className={cx('min-w-0 !py-1.5', r.include && !r.date && '!border-rose-400')} />
                  <Input aria-label="الساعة" type="time" value={r.time} onChange={(e) => update(r.key, { time: e.target.value })} className="min-w-0 !py-1.5" />
                  <Select aria-label="الصعوبة" value={r.difficulty} onChange={(e) => update(r.key, { difficulty: Number(e.target.value) as ExamDifficulty })} className="col-span-2 min-w-0 !py-1.5">
                    {([1, 2, 3] as ExamDifficulty[]).map((d) => <option key={d} value={d}>الصعوبة: {DIFFICULTY_LABEL[d]}</option>)}
                  </Select>
                </div>
                {r.duplicate && <p className="mt-1 ps-7 text-xs text-amber-700 dark:text-amber-300">موجود مسبقًا في امتحاناتك</p>}
                {r.source && <p className="mt-1 truncate ps-7 text-xs text-stone-400" dir="auto">من النص: {r.source}</p>}
              </Card>
            ))}
          </div>
          <Button variant="ghost" className="mt-2" onClick={addRow}><Plus size={18} /> إضافة صف</Button>

          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-stone-500">النص المقروء من الصورة</summary>
            <pre dir="auto" className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-xl bg-stone-100 p-3 text-xs dark:bg-white/5">{text || '—'}</pre>
          </details>

          <div className="sticky bottom-24 z-10 mt-4 md:bottom-4">
            <Button size="lg" className="w-full shadow-lg" onClick={askSave} disabled={!rows.length}>مراجعة وحفظ ({num(chosen.length)})</Button>
          </div>
        </>
      )}

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="تأكيد حفظ الجدول" footer={
        <>
          <Button className="flex-1" onClick={save}>تأكيد الحفظ</Button>
          <Button variant="secondary" onClick={() => setConfirmOpen(false)}>رجوع للتعديل</Button>
        </>
      }>
        <p className="mb-2 text-sm text-stone-500">سيُضاف {num(chosen.length)} امتحان إلى جدولك. يمكنك تعديل أي امتحان لاحقًا.</p>
        <ul className="divide-y divide-stone-200 text-sm dark:divide-white/10">
          {chosen.slice().sort((a, b) => a.date.localeCompare(b.date)).map((r) => (
            <li key={r.key} className="flex justify-between gap-2 py-2">
              <span className="font-medium">{r.title}</span>
              <span className="text-stone-500">{r.date && fmtDate(r.date, { weekday: 'short', day: 'numeric', month: 'short' })}{r.time && ` · ${timeLabel(r.time)}`}</span>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  )
}
