import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, ImagePlus, Plus, ScanText, Trash2, WifiOff } from 'lucide-react'
import { db, uid, alive, type Exam, type ExamDifficulty } from '../db/db'
import { Button, Card, Input, Modal, PageHeader, ProgressBar, Select, cx, toast } from '../components/ui'
import { fmtDate, num, timeLabel } from '../lib/dates'
import { parseExamText, rowsFromWords, type OcrWord } from '../lib/examParse'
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
  'recognizing text': 'قراءة النص',
}

/** Scales to try, best guess first: big phone photos are shrunk, small screenshots enlarged a little (too large text hurts OCR). */
function scalesFor(long: number): number[] {
  const first = long > 2200 ? 2000 / long : long < 1000 ? Math.min(1.5, 1400 / long) : 1
  const second = long > 2200 ? 1300 / long : first === 1 ? (long > 1500 ? 0.65 : 1.4) : 1
  return [first, second]
}

/** Grayscale + gentle contrast stretch at the given scale. */
async function prepare(bmp: ImageBitmap, scale: number): Promise<HTMLCanvasElement> {
  const w = Math.round(bmp.width * scale)
  const h = Math.round(bmp.height * scale)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, w, h)
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  const hist = new Uint32Array(256)
  for (let i = 0; i < d.length; i += 4) {
    const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000
    d[i] = g
    hist[g | 0]++
  }
  // stretch between the 2nd and 98th percentile
  const n = w * h
  let lo = 0, hi = 255, acc = 0
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.02) { lo = v; break } }
  acc = 0
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.02) { hi = v; break } }
  // gentle: never turn a clean screenshot into a hard black/white image
  lo = Math.min(lo, 90)
  hi = Math.max(hi, 170)
  const span = Math.max(1, hi - lo)
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / span))
    d[i] = d[i + 1] = d[i + 2] = v
  }
  ctx.putImageData(img, 0, 0)
  return c
}

/** OCR the image; when the first pass finds fewer than two dated rows, a second pass at another scale; the better one wins. */
async function runOcr(file: File, onProgress: (status: string, p: number) => void): Promise<string> {
  const bmp = await createImageBitmap(file)
  const { createWorker } = await import('tesseract.js')
  const base = (p: string) => new URL(p, document.baseURI).href
  const worker = await createWorker(['ara', 'eng'], 1, {
    workerPath: base('./ocr/worker.min.js'),
    corePath: base('./ocr/core/'),
    langPath: base('./ocr/lang'),
    gzip: true,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => onProgress(m.status, m.progress),
  })
  // PSM 3 = automatic layout; 11 = sparse text (scattered table cells). tesseract.js defaults to 6 (one block), which misses tables.
  const once = async (scale: number, psm: '3' | '11') => {
    await worker.setParameters({ tessedit_pageseg_mode: psm as never })
    const { data } = await worker.recognize(await prepare(bmp, scale), {}, { text: true, blocks: true })
    const words: OcrWord[] = (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
    // rows rebuilt from word positions keep each table row on one line
    return words.length ? rowsFromWords(words) : data.text
  }
  const dated = (t: string) => parseExamText(t).filter((r) => r.date).length
  try {
    const [s1, s2] = scalesFor(Math.max(bmp.width, bmp.height))
    const a = await once(s1, '3')
    if (dated(a) >= 2) return a
    const b = await once(s2, '11')
    return dated(b) > dated(a) ? b : a
  } finally {
    bmp.close?.()
    await worker.terminate()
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
    setRows([])
    setError(null)
  }

  const isDup = (title: string, date: string) => !!existing?.some((e) => e.date === date && e.title.trim() === title.trim())

  const read = async () => {
    if (!file) return
    setBusy(true)
    setError(null)
    setProg({ status: 'loading tesseract core', p: 0 })
    try {
      const raw = await runOcr(file, (status, p) => setProg({ status, p }))
      setText(raw)
      const parsed = parseExamText(raw)
      setRows(parsed.map((r) => ({ key: uid(), include: !!r.date && !isDup(r.title, r.date), title: r.title, date: r.date, time: r.time, difficulty: 2, source: r.source, duplicate: isDup(r.title, r.date) })))
      if (!parsed.length) toast('لم أتعرف على امتحانات؛ أضفها يدويًا أو جرّب صورة أوضح')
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
            <li>في أول استخدام يُنزَّل محرك القراءة (نحو ٨ م.ب) مرة واحدة، ثم يعمل دون إنترنت.</li>
          </ul>
        </Card>
      )}

      {text !== null && (
        <>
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
