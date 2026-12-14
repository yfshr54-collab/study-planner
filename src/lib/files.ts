import { db, uid, type FileMeta } from '../db/db'
import { getSettings } from './settings'

export async function compressImage(file: File, max = 1800, quality = 0.82): Promise<Blob> {
  if (!getSettings().compressImages || !file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return file
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
    if (scale === 1 && file.size < 600 * 1024) return file
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * scale)
    c.height = Math.round(bmp.height * scale)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', quality))
    return out && out.size < file.size ? out : file
  } catch {
    return file
  }
}

export async function addFiles(list: FileList | File[], opts: { subjectId: string; folderId: string | null; lessonIds?: string[] }) {
  const ids: string[] = []
  for (const f of Array.from(list)) {
    const data = await compressImage(f)
    const id = uid()
    const meta: FileMeta = {
      id, subjectId: opts.subjectId, folderId: opts.folderId, name: f.name.replace(/\.[^.]+$/, ''),
      description: '', tags: [], mime: data.type || f.type || 'application/octet-stream', size: data.size,
      lessonIds: opts.lessonIds || [], createdAt: Date.now(),
    }
    await db.transaction('rw', db.files, db.blobs, async () => {
      await db.files.add(meta)
      await db.blobs.add({ id, data })
    })
    ids.push(id)
  }
  return ids
}

export const isPdf = (f: FileMeta) => f.mime === 'application/pdf'
export const isImage = (f: FileMeta) => f.mime.startsWith('image/')
export const fileIcon = (f: FileMeta) => (isPdf(f) ? '📄' : isImage(f) ? '🖼️' : f.mime.startsWith('audio/') ? '🎧' : '📎')
