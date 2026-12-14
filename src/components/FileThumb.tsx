import { useEffect, useState } from 'react'
import { db, type FileMeta } from '../db/db'
import { fileIcon, isImage } from '../lib/files'

export default function FileThumb({ f, size = 48 }: { f: FileMeta; size?: number }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!isImage(f)) return
    let u: string | null = null
    let live = true
    db.blobs.get(f.id).then((b) => {
      if (b && live) { u = URL.createObjectURL(b.data); setUrl(u) }
    })
    return () => { live = false; if (u) URL.revokeObjectURL(u) }
  }, [f.id, f.mime]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-stone-100 dark:bg-white/5" style={{ width: size, height: size, fontSize: size * 0.45 }}>
      {url ? <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" /> : fileIcon(f)}
    </div>
  )
}
