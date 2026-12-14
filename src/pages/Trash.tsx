import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { Button, Card, Empty, PageHeader, toast } from '../components/ui'
import { fileIcon } from '../lib/files'
import { fmtDate, dayKey } from '../lib/dates'

type Item = { id: string; table: 'subjects' | 'units' | 'lessons' | 'files'; title: string; kind: string; deletedAt: number; icon: string }

export default function Trash() {
  const items = useLiveQuery(async () => {
    const out: Item[] = []
    for (const s of await db.subjects.filter((x) => !!x.deletedAt).toArray()) out.push({ id: s.id, table: 'subjects', title: s.name, kind: 'مادة', deletedAt: s.deletedAt!, icon: s.icon })
    for (const u of await db.units.filter((x) => !!x.deletedAt).toArray()) out.push({ id: u.id, table: 'units', title: u.title, kind: 'وحدة', deletedAt: u.deletedAt!, icon: '🧩' })
    for (const l of await db.lessons.filter((x) => !!x.deletedAt).toArray()) out.push({ id: l.id, table: 'lessons', title: l.title, kind: 'درس', deletedAt: l.deletedAt!, icon: '📝' })
    for (const f of await db.files.filter((x) => !!x.deletedAt).toArray()) out.push({ id: f.id, table: 'files', title: f.name, kind: 'ملف', deletedAt: f.deletedAt!, icon: fileIcon(f) })
    return out.sort((a, b) => b.deletedAt - a.deletedAt)
  }, [])

  const restore = async (it: Item) => {
    await db.table(it.table).update(it.id, { deletedAt: null })
    if (it.table === 'units') await db.lessons.where('unitId').equals(it.id).modify({ deletedAt: null })
    toast('تمت الاستعادة ✓')
  }
  const purge = async (it: Item) => {
    if (!confirm('حذف نهائي؟ لا يمكن التراجع.')) return
    await db.table(it.table).delete(it.id)
    if (it.table === 'files') await db.blobs.delete(it.id)
  }

  return (
    <div>
      <PageHeader back title="سلة المحذوفات" subtitle="تُحذف العناصر نهائيًا بعد 30 يومًا" />
      {!items?.length && <Empty icon="🗑️" title="السلة فارغة" />}
      <div className="space-y-2">
        {items?.map((it) => (
          <Card key={it.table + it.id} className="flex items-center gap-3 !p-3">
            <span className="text-xl">{it.icon}</span>
            <div className="min-w-0 flex-1"><div className="truncate font-medium">{it.title}</div><div className="text-xs text-stone-500">{it.kind} · حُذف {fmtDate(dayKey(new Date(it.deletedAt)), { day: 'numeric', month: 'short' })}</div></div>
            <Button size="sm" variant="soft" onClick={() => restore(it)}>استعادة</Button>
            <Button size="sm" variant="ghost" onClick={() => purge(it)}>حذف</Button>
          </Card>
        ))}
      </div>
    </div>
  )
}
