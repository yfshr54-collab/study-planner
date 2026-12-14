import JSZip from 'jszip'
import { db, DATA_TABLES } from '../db/db'
import { dayKey } from './dates'
import { saveSettings } from './settings'

export async function exportBackup(): Promise<Blob> {
  const zip = new JSZip()
  const data: Record<string, unknown[]> = {}
  for (const t of DATA_TABLES) data[t] = await db.table(t).toArray()
  zip.file('data.json', JSON.stringify({ app: 'learning-planner', version: 1, exportedAt: Date.now(), data }))
  const blobs = await db.blobs.toArray()
  for (const b of blobs) zip.file(`files/${b.id}`, b.data)
  return zip.generateAsync({ type: 'blob', compression: 'STORE' })
}

export async function downloadBackup() {
  const blob = await exportBackup()
  const name = `learning-planner-backup-${dayKey()}.zip`
  const file = new File([blob], name, { type: 'application/zip' })
  // On Android, share sheet lets the user save to Drive / Files directly
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean }
  let shared = false
  if (nav.canShare && nav.canShare({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ files: [file], title: name })
      shared = true
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false
    }
  }
  if (!shared) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  await saveSettings({ lastBackupAt: Date.now() })
  return true
}

export async function importBackup(file: File) {
  const zip = await JSZip.loadAsync(file)
  const json = await zip.file('data.json')?.async('string')
  if (!json) throw new Error('الملف ليس نسخة احتياطية صالحة')
  const parsed = JSON.parse(json) as { app: string; data: Record<string, unknown[]> }
  if (parsed.app !== 'learning-planner') throw new Error('الملف ليس نسخة احتياطية من هذا التطبيق')
  const blobs: { id: string; data: Blob }[] = []
  const folder = zip.folder('files')
  if (folder) {
    const entries: JSZip.JSZipObject[] = []
    folder.forEach((_, f) => { if (!f.dir) entries.push(f) })
    const metas = new Map(((parsed.data.files || []) as { id: string; mime: string }[]).map((f) => [f.id, f.mime]))
    for (const f of entries) {
      const id = f.name.replace(/^files\//, '')
      const ab = await f.async('arraybuffer')
      blobs.push({ id, data: new Blob([ab], { type: metas.get(id) || 'application/octet-stream' }) })
    }
  }
  const tables = [...DATA_TABLES.map((t) => db.table(t)), db.blobs]
  await db.transaction('rw', tables, async () => {
    for (const t of tables) await t.clear()
    for (const t of DATA_TABLES) {
      const rows = parsed.data[t]
      if (rows?.length) await db.table(t).bulkPut(rows)
    }
    if (blobs.length) await db.blobs.bulkPut(blobs)
  })
}

export async function exportCSV(): Promise<void> {
  const subjects = new Map((await db.subjects.toArray()).map((s) => [s.id, s.name]))
  const lessons = new Map((await db.lessons.toArray()).map((l) => [l.id, l.title]))
  const rows = (await db.sessions.orderBy('startedAt').toArray()).map((s) => [
    s.date, new Date(s.startedAt).toLocaleTimeString('en-GB'), subjects.get(s.subjectId) || '', s.lessonId ? lessons.get(s.lessonId) || '' : '',
    Math.round(s.focusSeconds / 60), Math.round(s.pauseSeconds / 60), s.mode, (s.notes || '').replace(/\n/g, ' '),
  ])
  const head = ['التاريخ', 'الوقت', 'المادة', 'الدرس', 'دقائق التركيز', 'دقائق التوقف', 'النوع', 'ملاحظات']
  const csv = '﻿' + [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  a.download = `study-sessions-${dayKey()}.csv`
  a.click()
}

export async function purgeTrash() {
  const limit = Date.now() - 30 * 86400000
  const old = (t: { deletedAt?: number | null }) => !!t.deletedAt && t.deletedAt < limit
  const files = (await db.files.toArray()).filter(old)
  await db.files.bulkDelete(files.map((f) => f.id))
  await db.blobs.bulkDelete(files.map((f) => f.id))
  for (const t of ['subjects', 'units', 'lessons', 'folders'] as const) {
    const rows = (await db.table(t).toArray()).filter(old)
    await db.table(t).bulkDelete(rows.map((r: { id: string }) => r.id))
  }
}

export async function storageInfo() {
  const persisted = (await navigator.storage?.persisted?.()) ?? false
  const est = (await navigator.storage?.estimate?.()) ?? {}
  return { persisted, usage: est.usage || 0, quota: est.quota || 0 }
}

export async function requestPersist() {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
