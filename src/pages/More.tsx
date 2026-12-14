import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { MORE } from '../components/Layout'
import { Card, PageHeader } from '../components/ui'

export default function More() {
  return (
    <div>
      <PageHeader title="المزيد" />
      <Card className="!p-0 divide-y divide-stone-100 dark:divide-white/5">
        {MORE.map((m) => (
          <Link key={m.to} to={m.to} className="flex items-center gap-3 px-4 py-3.5">
            <m.icon size={20} className="text-brand-600 dark:text-brand-300" />
            <span className="flex-1 font-medium">{m.label}</span>
            <ChevronLeft size={18} className="text-stone-400" />
          </Link>
        ))}
      </Card>
    </div>
  )
}
