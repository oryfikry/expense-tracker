import { Home, WalletCards, Plus, ReceiptText, UserRound, X } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { useUiStore } from '../../stores/ui-store'

const tabs = [
  { to: '/', label: 'Dashboard', icon: Home },
  { to: '/wallets', label: 'Dompet', icon: WalletCards },
  { to: '/transactions', label: 'Transaksi', icon: ReceiptText },
  { to: '/profile', label: 'Profil', icon: UserRound },
]

export function BottomNav() {
  const open = useUiStore((state) => state.quickAddOpen)
  const setOpen = useUiStore((state) => state.setQuickAddOpen)

  return <>
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[560px] px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <nav className="pointer-events-auto flex items-center justify-between rounded-[2rem] border border-white/80 bg-white/95 px-3 py-3 shadow-[0_16px_40px_rgba(23,23,23,0.16)] backdrop-blur" aria-label="Navigasi utama">
        {tabs.slice(0, 2).map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} aria-label={label} title={label} className={({ isActive }) => `flex h-12 w-12 items-center justify-center rounded-2xl transition active:scale-95 ${isActive ? 'bg-panel text-limeDark' : 'text-neutral-500 hover:bg-panel'}`}><Icon size={24} strokeWidth={2.2} /></NavLink>)}
        <button onClick={() => setOpen(true)} className="-mt-10 flex h-20 w-20 items-center justify-center rounded-full border-[5px] border-canvas bg-lime text-ink shadow-[0_14px_28px_rgba(174,221,0,0.35)] transition active:scale-95" aria-label="Tambah transaksi"><Plus size={37} strokeWidth={3} /></button>
        {tabs.slice(2).map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} aria-label={label} title={label} className={({ isActive }) => `flex h-12 w-12 items-center justify-center rounded-2xl transition active:scale-95 ${isActive ? 'bg-panel text-limeDark' : 'text-neutral-500 hover:bg-panel'}`}><Icon size={24} strokeWidth={2.2} /></NavLink>)}
      </nav>
    </div>
    {open && <QuickAdd onClose={() => setOpen(false)} />}
  </>
}

function QuickAdd({ onClose }) {
  const items = [
    { to: '/transactions/new', icon: Plus, title: 'Catat transaksi', caption: 'Pemasukan atau pengeluaran' },
  ]
  return <div className="fixed inset-0 z-40 flex items-end bg-black/25 px-4" role="dialog" aria-modal="true" aria-label="Tambah catatan">
    <div className="mx-auto w-full max-w-[528px] rounded-t-5xl bg-white p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-float">
      <div className="mb-5 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Mulai dari sini</p><h2 className="text-2xl font-black">Tambah catatan</h2></div><button className="icon-button" onClick={onClose} aria-label="Tutup"><X /></button></div>
      <div className="space-y-2">{items.map(({ to, icon: Icon, title, caption }) => <Link key={to} onClick={onClose} to={to} className="flex items-center gap-4 rounded-3xl p-4 transition hover:bg-panel"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-lime"><Icon size={21} /></span><span><b className="block text-sm">{title}</b><small className="text-xs text-muted">{caption}</small></span></Link>)}</div>
    </div>
  </div>
}
