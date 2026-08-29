import { ArrowLeft, Bell } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

export function PageHeader({ title, eyebrow, back = false, action, className = '' }) {
  const navigate = useNavigate()
  return <header className={`mb-6 flex items-center justify-between ${className}`}>
    <div className="flex min-w-0 items-center gap-2">{back && <button className="icon-button -ml-2 shrink-0" onClick={() => navigate(-1)} aria-label="Kembali"><ArrowLeft /></button>}<div className="min-w-0">{eyebrow && <p className="mb-0.5 text-xs font-semibold uppercase tracking-[0.12em] text-muted">{eyebrow}</p>}<h1 className="truncate text-3xl font-black tracking-tight">{title}</h1></div></div>
    {action || (!back && <button className="icon-button border border-line" aria-label="Notifikasi"><Bell size={19} /></button>)}
  </header>
}
