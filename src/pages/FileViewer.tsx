import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, ChevronLeft, Download, Info, Minus, Plus } from 'lucide-react'
import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { db, alive } from '../db/db'
import { Button, Empty, IconBtn } from '../components/ui'
import FileEditModal from '../components/FileEditModal'
import { isImage, isPdf } from '../lib/files'
import { num } from '../lib/dates'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
const base = new URL('./pdfjs/', document.baseURI).toString()

export default function FileViewer() {
  const { id } = useParams()
  const nav = useNavigate()
  const meta = useLiveQuery(() => db.files.get(id!), [id])
  const blob = useLiveQuery(() => db.blobs.get(id!), [id])
  const siblings = useLiveQuery(async () => {
    if (!meta || !isImage(meta)) return []
    return (await db.files.where('subjectId').equals(meta.subjectId).filter((f) => alive(f) && f.folderId === meta.folderId && isImage(f)).sortBy('createdAt'))
  }, [meta?.id])
  const lessons = useLiveQuery(async () => (meta ? (await db.lessons.bulkGet(meta.lessonIds)).filter((l) => l && !l.deletedAt) : []), [meta?.lessonIds.join()])
  const [info, setInfo] = useState(false)

  if (meta === undefined || blob === undefined) return <div className="fixed inset-0 z-50 bg-stone-900" />
  if (!meta || !blob) return <Empty icon="📄" title="الملف غير موجود" action={<Button onClick={() => nav(-1)}>رجوع</Button>} />

  const idx = siblings?.findIndex((s) => s.id === meta.id) ?? -1
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob.data)
    a.download = meta.name + (isPdf(meta) ? '.pdf' : '')
    a.click()
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-stone-800 text-white">
      <div className="flex items-center gap-2 bg-stone-900 px-2 py-2">
        <IconBtn label="رجوع" className="!text-white hover:!bg-white/10" onClick={() => nav(-1)}><ChevronRight size={22} /></IconBtn>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{meta.name}</div>
          {!!lessons?.length && <div className="truncate text-xs text-white/60">🔗 {lessons.map((l) => l!.title).join('، ')}</div>}
        </div>
        <IconBtn label="معلومات" className="!text-white hover:!bg-white/10" onClick={() => setInfo(true)}><Info size={20} /></IconBtn>
        <IconBtn label="تنزيل" className="!text-white hover:!bg-white/10" onClick={download}><Download size={20} /></IconBtn>
      </div>
      {isPdf(meta) ? <PdfView data={blob.data} fileId={meta.id} startPage={meta.lastPage || 1} /> :
        isImage(meta) ? (
          <ImageView data={blob.data} prev={idx > 0 ? () => nav(`/file/${siblings![idx - 1].id}`, { replace: true }) : undefined} next={siblings && idx >= 0 && idx < siblings.length - 1 ? () => nav(`/file/${siblings[idx + 1].id}`, { replace: true }) : undefined} pos={siblings && siblings.length > 1 ? `${num(idx + 1)} / ${num(siblings.length)}` : ''} />
        ) : <div className="p-8 text-center"><p className="mb-4">لا يمكن عرض هذا النوع داخل التطبيق.</p><Button onClick={download}>تنزيل الملف</Button></div>}
      {meta.description && <div className="bg-stone-900 px-4 py-2 text-sm text-white/80">{meta.description}</div>}
      {info && <div className="text-stone-800 dark:text-stone-100"><FileEditModal file={meta} onClose={() => setInfo(false)} /></div>}
    </div>
  )
}

function ImageView({ data, prev, next, pos }: { data: Blob; prev?: () => void; next?: () => void; pos: string }) {
  const [url, setUrl] = useState('')
  const [zoom, setZoom] = useState(false)
  const touch = useRef<number | null>(null)
  useEffect(() => {
    const u = URL.createObjectURL(data)
    setUrl(u)
    setZoom(false)
    return () => URL.revokeObjectURL(u)
  }, [data])
  return (
    <div className="relative flex-1 overflow-auto" onTouchStart={(e) => (touch.current = e.touches[0].clientX)} onTouchEnd={(e) => {
      if (zoom || touch.current == null) return
      const dx = e.changedTouches[0].clientX - touch.current
      if (dx > 60) next?.() // RTL: swipe right => next
      if (dx < -60) prev?.()
      touch.current = null
    }}>
      {url && <img src={url} alt="" onDoubleClick={() => setZoom(!zoom)} onClick={() => setZoom(!zoom)} className={zoom ? 'max-w-none' : 'mx-auto h-full w-full object-contain'} style={zoom ? { width: '220%' } : undefined} />}
      {prev && <button aria-label="السابقة" onClick={prev} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-2"><ChevronRight /></button>}
      {next && <button aria-label="التالية" onClick={next} className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-2"><ChevronLeft /></button>}
      {pos && <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-1 text-sm">{pos}</div>}
    </div>
  )
}

function PdfView({ data, fileId, startPage: initialPage }: { data: Blob; fileId: string; startPage: number }) {
  const [startPage] = useState(initialPage)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [err, setErr] = useState('')
  const [scale, setScale] = useState(1)
  const [page, setPage] = useState(startPage)
  const [width, setWidth] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const restored = useRef(false)

  useEffect(() => {
    let task: ReturnType<typeof pdfjs.getDocument> | null = null
    let cancelled = false
    data.arrayBuffer().then((buf) => {
      if (cancelled) return
      task = pdfjs.getDocument({ data: new Uint8Array(buf), cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/' })
      task.promise.then(setDoc, (e) => setErr(String(e?.message || e)))
    })
    return () => { cancelled = true; task?.destroy() }
  }, [data])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // remember the page (only after the initial restore)
  useEffect(() => {
    if (!restored.current) return
    const t = setTimeout(() => db.files.update(fileId, { lastPage: page }), 600)
    return () => clearTimeout(t)
  }, [page, fileId])
  const onScroll = () => {
    const el = box.current
    if (!el) return
    const mid = el.scrollTop + el.clientHeight / 3
    let cur = 1
    el.querySelectorAll<HTMLElement>('[data-page]').forEach((p) => { if (p.offsetTop <= mid) cur = +p.dataset.page! })
    setPage(cur)
  }

  const scrollTo = (n: number) => box.current?.querySelector(`[data-page="${n}"]`)?.scrollIntoView()

  useEffect(() => {
    if (doc && width && !restored.current) {
      setTimeout(() => { if (startPage > 1) scrollTo(startPage); restored.current = true }, 300)
    }
  }, [doc, width, startPage])

  if (err) return <div className="p-8 text-center text-white/80">تعذّر فتح الملف: {err}</div>
  return (
    <>
      <div ref={box} onScroll={onScroll} className="relative flex-1 overflow-auto bg-stone-700 py-3" dir="ltr" style={{ overflowAnchor: 'none' }}>
        {!doc && <div className="p-8 text-center text-white/60">جارٍ فتح الملف…</div>}
        {doc && width > 0 && Array.from({ length: doc.numPages }, (_, i) => (
          <PdfPage key={i} doc={doc} n={i + 1} width={Math.min(width - 16, 900) * scale} root={box.current} />
        ))}
      </div>
      {doc && (
        <div className="flex items-center justify-center gap-3 bg-stone-900 py-2 text-sm">
          <IconBtn label="تصغير" className="!text-white" onClick={() => setScale((s) => Math.max(0.5, s - 0.25))}><Minus size={18} /></IconBtn>
          <span className="tabular">{num(page)} / {num(doc.numPages)}</span>
          <IconBtn label="تكبير" className="!text-white" onClick={() => setScale((s) => Math.min(3, s + 0.25))}><Plus size={18} /></IconBtn>
          <input type="number" min={1} max={doc.numPages} placeholder="صفحة" className="w-16 rounded bg-white/10 px-2 py-1 text-center" onKeyDown={(e) => { if (e.key === 'Enter') scrollTo(+(e.target as HTMLInputElement).value) }} />
        </div>
      )}
    </>
  )
}

function PdfPage({ doc, n, width, root }: { doc: PDFDocumentProxy; n: number; width: number; root: HTMLElement | null }) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [ratio, setRatio] = useState(1.414)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    doc.getPage(n).then((p) => { const v = p.getViewport({ scale: 1 }); setRatio(v.height / v.width) })
  }, [doc, n])

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const io = new IntersectionObserver((es) => {
      for (const e of es) setVisible(e.isIntersecting)
    }, { root, rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [n, root])

  useEffect(() => {
    if (!visible || !canvas.current) return
    let task: { cancel: () => void; promise: Promise<void> } | null = null
    let dead = false
    doc.getPage(n).then((p) => {
      if (dead || !canvas.current) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const v = p.getViewport({ scale: (width / p.getViewport({ scale: 1 }).width) * dpr })
      const c = canvas.current
      c.width = v.width
      c.height = v.height
      task = p.render({ canvas: c, viewport: v })
      task.promise.catch(() => {})
    })
    return () => { dead = true; task?.cancel() }
  }, [visible, doc, n, width])

  return (
    <div ref={wrap} data-page={n} className="mx-auto mb-3 bg-white shadow" style={{ width, height: width * ratio }}>
      {visible && <canvas ref={canvas} style={{ width: '100%', height: '100%' }} />}
    </div>
  )
}
