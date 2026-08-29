import { Database, LogOut, Server, Upload } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { PageHeader } from '../../components/ui/page-header'
import { Card } from '../../components/ui/card'
import { useAuthStore } from '../../stores/auth-store'
import { useFinanceStore } from '../../stores/finance-store'
import { readLocalV1Storage } from '../import/local-v1-storage'

export function ProfilePage() {
  const navigate = useNavigate()
  const { user, signOut } = useAuthStore((state) => ({ user: state.user, signOut: state.signOut }))
  const dashboardStatus = useFinanceStore((state) => state.dashboardStatus)
  const [signingOut, setSigningOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const localImport = readLocalV1Storage()
  const leave = async () => {
    if (signingOut) return
    setSigningOut(true)
    setLogoutError('')
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch {
      setLogoutError('Sesi belum dapat diakhiri. Periksa koneksi, lalu coba lagi.')
    } finally {
      setSigningOut(false)
    }
  }
  const initial = user?.displayName?.slice(0, 1).toUpperCase() || 'B'
  const importSummary = localImport.status === 'ready'
    ? `${Object.values(localImport.counts).reduce((total, count) => total + count, 0)} catatan siap ditinjau`
    : localImport.status === 'invalid'
      ? 'Data browser perlu diperbaiki sebelum diimpor'
      : 'Tidak ada cadangan browser yang ditemukan'

  return <div className="page-content safe-bottom">
    <PageHeader title="Profil" eyebrow="Akun" />
    <section className="mb-6 flex items-center gap-4 rounded-4xl bg-lavender p-5"><span className="flex h-16 w-16 items-center justify-center rounded-full bg-ink text-2xl font-black text-white">{initial}</span><span className="min-w-0"><h2 className="truncate text-xl font-black">{user?.displayName || 'Pengguna Budgdt.'}</h2><p className="truncate text-sm text-muted">{user?.email || 'Sesi belum tersedia'}</p></span></section>
    <section className="mb-6"><h2 className="mb-3 text-sm font-bold uppercase tracking-[0.12em] text-muted">Data akun</h2><Card className="p-4"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-panel"><Server size={18} /></span><span><b className="block text-sm">Data disimpan di server</b><small className="text-xs text-muted">{dashboardStatus === 'ready' ? 'Data akun berhasil dimuat.' : dashboardStatus === 'loading' ? 'Memuat data akun…' : 'Dashboard akan memuat data terbaru dari server.'}</small></span></div></Card></section>
    <section className="mb-6"><h2 className="mb-3 text-sm font-bold uppercase tracking-[0.12em] text-muted">Pindahkan data</h2><Card className="p-4"><Link to="/import" className="flex items-center gap-3 rounded-2xl transition hover:bg-panel"><span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-lime"><Upload size={18} /></span><span className="min-w-0 flex-1"><b className="block text-sm">Impor data browser</b><small className="block truncate text-xs text-muted">{importSummary}</small></span><Database className="text-muted" size={18} /></Link></Card></section>
    <button type="button" onClick={() => void leave()} disabled={signingOut} className="flex w-full items-center gap-3 rounded-3xl border border-line bg-white p-4 text-left transition hover:bg-panel disabled:cursor-not-allowed disabled:opacity-60"><span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-panel"><LogOut size={18} /></span><span><b className="block text-sm">{signingOut ? 'Mengakhiri sesi…' : 'Keluar'}</b><small className="text-muted">Akhiri sesi akun ini</small></span></button>
    {logoutError && <p className="mt-3 text-sm font-semibold text-red-700" role="alert">{logoutError}</p>}
  </div>
}
