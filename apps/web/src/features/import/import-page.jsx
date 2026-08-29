import { useState } from 'react'
import { AlertTriangle, CheckCircle2, DatabaseBackup, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError } from '../../services/api/api-error'
import { apiClient } from '../../services/api/client'
import { useFinanceStore } from '../../stores/finance-store'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { PageHeader } from '../../components/ui/page-header'
import { LOCAL_V1_STORAGE_KEY, readLocalV1Storage } from './local-v1-storage'

const localCalendarDate = (now = new Date()) => {
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

const countLabels = [
  ['wallets', 'Dompet'],
  ['categories', 'Kategori'],
  ['transactions', 'Transaksi'],
  ['goals', 'Target'],
  ['assets', 'Aset'],
]

const messageForError = (error, fallback) => {
  if (error instanceof ApiError) {
    if (error.status === 409) return 'Akun ini sudah memiliki data keuangan. Impor hanya dapat dilakukan ke akun yang kosong.'
    return error.problem.detail || error.message || fallback
  }
  return fallback
}

export function ImportPage() {
  const navigate = useNavigate()
  const resetFinance = useFinanceStore((state) => state.resetFinance)
  const loadDashboard = useFinanceStore((state) => state.loadDashboard)
  const [source, setSource] = useState(readLocalV1Storage)
  const [confirmed, setConfirmed] = useState(false)
  const [clearConfirmed, setClearConfirmed] = useState(false)
  const [phase, setPhase] = useState('idle')
  const [message, setMessage] = useState('')

  const refresh = () => {
    setSource(readLocalV1Storage())
    setConfirmed(false)
    setClearConfirmed(false)
    setPhase('idle')
    setMessage('')
  }

  const importData = async () => {
    if (phase !== 'idle' || !confirmed) return

    const current = readLocalV1Storage()
    setSource(current)
    if (current.status !== 'ready') {
      setConfirmed(false)
      setMessage('Data browser berubah atau tidak lagi valid. Impor tidak dikirim.')
      return
    }

    setPhase('submitting')
    setMessage('')
    try {
      const result = await apiClient.importLocalV1(current.payload)
      setPhase('verifying')
      resetFinance()
      await loadDashboard(localCalendarDate())

      try {
        localStorage.removeItem(LOCAL_V1_STORAGE_KEY)
      } catch {
        setPhase('idle')
        setMessage('Data sudah tersimpan di server, tetapi salinan browser belum dapat dihapus. Coba lagi dari halaman ini setelah penyimpanan browser tersedia.')
        return
      }

      setSource({ status: 'missing' })
      navigate('/', { replace: true, state: { importResult: result.duplicate ? 'duplicate' : 'imported' } })
    } catch (error) {
      setPhase('idle')
      setMessage(messageForError(error, 'Impor atau verifikasi data server belum berhasil. Salinan browser tetap disimpan.'))
    }
  }

  const clearInvalidData = () => {
    if (!clearConfirmed || phase !== 'idle') return
    try {
      localStorage.removeItem(LOCAL_V1_STORAGE_KEY)
      setSource({ status: 'missing' })
      setClearConfirmed(false)
      setMessage('Salinan data browser yang tidak valid telah dihapus. Tidak ada data yang diunggah.')
    } catch {
      setMessage('Data browser belum dapat dihapus. Periksa izin penyimpanan browser, lalu coba lagi.')
    }
  }

  const busy = phase === 'submitting' || phase === 'verifying'

  return <div className="page-content safe-bottom">
    <PageHeader title="Impor data" eyebrow="Pindahkan dari browser" back />
    {source.status === 'ready' && <ReadyState source={source} confirmed={confirmed} setConfirmed={setConfirmed} busy={busy} phase={phase} message={message} onImport={() => void importData()} onRefresh={refresh} />}
    {source.status === 'invalid' && <InvalidState source={source} clearConfirmed={clearConfirmed} setClearConfirmed={setClearConfirmed} message={message} onClear={clearInvalidData} onRefresh={refresh} />}
    {source.status === 'missing' && <MissingState message={message} onRefresh={refresh} />}
    {source.status === 'unavailable' && <UnavailableState source={source} onRefresh={refresh} />}
  </div>
}

function ReadyState({ source, confirmed, setConfirmed, busy, phase, message, onImport, onRefresh }) {
  return <>
    <section className="mb-6 overflow-hidden rounded-[2.8rem] bg-ink p-6 text-white shadow-soft">
      <div className="flex items-start gap-4"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lime text-ink"><DatabaseBackup size={24} /></span><div><p className="text-xs font-black uppercase tracking-[0.18em] text-lime">Cadangan ditemukan</p><h2 className="mt-2 text-2xl font-black tracking-tight">Data siap ditinjau</h2><p className="mt-3 text-sm leading-6 text-neutral-300">Data lokal versi lama akan dipindahkan seluruhnya ke akun yang sedang masuk.</p></div></div>
    </section>
    <Card className="mb-5 p-5">
      <h2 className="text-lg font-black tracking-tight">Isi impor</h2>
      <dl className="mt-4 grid grid-cols-2 gap-3">{countLabels.map(([key, label]) => <div key={key} className="rounded-2xl bg-panel px-4 py-3"><dt className="text-xs font-bold uppercase tracking-[0.12em] text-muted">{label}</dt><dd className="mt-1 text-2xl font-black">{source.counts[key]}</dd></div>)}</dl>
    </Card>
    <section className="mb-5 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
      <div className="flex gap-3"><AlertTriangle className="mt-0.5 shrink-0" size={20} /><div><h2 className="font-black">Terikat ke akun ini</h2><p className="mt-1 text-sm leading-6">Setelah diimpor, data ini hanya tersedia untuk akun yang sedang masuk. Server akan menolak impor jika akun tersebut sudah memiliki data keuangan.</p></div></div>
    </section>
    <label className="mb-5 flex cursor-pointer items-start gap-3 rounded-3xl border border-line bg-white p-5">
      <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={busy} className="mt-1 h-4 w-4 accent-limeDark" />
      <span><b className="block text-sm">Saya memahami pemindahan ini</b><small className="mt-1 block text-sm leading-5 text-muted">Kirim semua data yang ditampilkan ke akun ini. Salinan browser tetap ada sampai data server dimuat ulang dan diverifikasi.</small></span>
    </label>
    {message && <StatusMessage message={message} error />}
    {phase === 'verifying' && <StatusMessage message="Impor diterima. Memuat ulang data dari server sebelum menghapus salinan browser…" />}
    <div className="flex flex-col gap-3"><Button type="button" className="w-full" disabled={!confirmed || busy} onClick={onImport}>{phase === 'submitting' ? 'Mengimpor data…' : phase === 'verifying' ? 'Memverifikasi data…' : 'Impor ke akun ini'}</Button><button type="button" className="min-h-11 text-sm font-bold text-muted underline underline-offset-4 disabled:opacity-50" disabled={busy} onClick={onRefresh}><RefreshCw className="mr-1 inline" size={15} /> Periksa ulang data browser</button></div>
  </>
}

function InvalidState({ source, clearConfirmed, setClearConfirmed, message, onClear, onRefresh }) {
  return <>
    <section className="mb-6 rounded-[2.8rem] border border-red-200 bg-red-50 p-6 text-red-950"><div className="flex gap-4"><AlertTriangle className="mt-0.5 shrink-0 text-red-700" size={25} /><div><p className="text-xs font-black uppercase tracking-[0.18em] text-red-700">Impor diblokir</p><h2 className="mt-2 text-2xl font-black tracking-tight">Data browser tidak valid</h2><p className="mt-3 text-sm leading-6">Tidak ada data yang akan diunggah. Perbaiki atau pulihkan salinan browser sebelum mencoba lagi.</p></div></div></section>
    <Card className="mb-5 p-5"><h2 className="font-black">Yang perlu diperbaiki</h2><ul className="mt-3 space-y-2 text-sm text-muted">{source.issues.map((issue) => <li key={issue} className="rounded-xl bg-panel px-3 py-2">{issue}</li>)}</ul><button type="button" onClick={onRefresh} className="mt-5 min-h-11 text-sm font-bold underline underline-offset-4"><RefreshCw className="mr-1 inline" size={15} /> Periksa ulang</button></Card>
    <section className="rounded-3xl border border-red-200 bg-white p-5"><div className="flex gap-3"><Trash2 className="shrink-0 text-red-700" size={20} /><div><h2 className="font-black">Hapus salinan yang tidak valid</h2><p className="mt-1 text-sm leading-6 text-muted">Tindakan ini hanya menghapus data browser ini dan tidak dapat dibatalkan.</p></div></div><label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl bg-red-50 p-4 text-sm"><input type="checkbox" checked={clearConfirmed} onChange={(event) => setClearConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 accent-red-700" /><span>Saya ingin menghapus salinan browser yang tidak valid.</span></label>{message && <StatusMessage message={message} error />}<Button type="button" variant="secondary" className="mt-4 w-full border-red-200 text-red-700 hover:bg-red-50" disabled={!clearConfirmed} onClick={onClear}>Hapus salinan browser</Button></section>
  </>
}

function MissingState({ message, onRefresh }) {
  return <section className="rounded-[2.8rem] border border-line bg-white p-7 text-center shadow-soft"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-panel"><CheckCircle2 className="text-emerald-600" size={27} /></span><h2 className="mt-5 text-2xl font-black tracking-tight">Tidak ada data lokal</h2><p className="mt-3 text-sm leading-6 text-muted">Tidak ditemukan cadangan versi lama di browser ini. Data akunmu tetap dikelola oleh server.</p>{message && <StatusMessage message={message} />}<div className="mt-6 flex flex-col gap-3"><Button type="button" variant="secondary" onClick={onRefresh}>Periksa ulang</Button><Link to="/" className="text-sm font-bold text-muted underline underline-offset-4">Kembali ke dashboard</Link></div></section>
}

function UnavailableState({ source, onRefresh }) {
  return <section className="rounded-[2.8rem] border border-line bg-white p-7 text-center shadow-soft"><ShieldCheck className="mx-auto text-muted" size={30} /><h2 className="mt-5 text-2xl font-black tracking-tight">Penyimpanan browser tidak tersedia</h2><p className="mt-3 text-sm leading-6 text-muted">{source.issues[0]}</p><Button type="button" variant="secondary" className="mt-6" onClick={onRefresh}>Coba lagi</Button></section>
}

function StatusMessage({ message, error = false }) {
  return <p role={error ? 'alert' : 'status'} className={`mb-4 rounded-2xl px-4 py-3 text-sm font-semibold ${error ? 'bg-red-50 text-red-700' : 'bg-panel text-muted'}`}>{message}</p>
}
