import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, Landmark, Pencil, Plus } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PageHeader } from '../../components/ui/page-header'
import { Card } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { TransactionCard } from '../../components/finance/transaction-card'
import { useFinanceStore } from '../../stores/finance-store'
import { apiClient, createIdempotencyKey } from '../../services/api/client'
import { formatMoney, parseMoney } from '../../domain/money'
import { today } from '../../domain/dates'

const errorText = (error) => error?.problem?.detail || error?.message || 'Data dompet belum dapat dimuat. Coba lagi.'

async function listAllTransactions(query = {}) {
  const items = []
  let cursor
  do {
    const page = await apiClient.listTransactions({ ...query, limit: 100, cursor })
    items.push(...page.items)
    cursor = page.nextCursor
  } while (cursor)
  return items
}

function WalletForm({ wallet, submitting, onSubmit, onCancel }) {
  const [form, setForm] = useState(() => ({
    name: wallet?.name || '',
    emoji: wallet?.emoji || '💳',
    color: wallet?.color || '#DCEAFF',
    type: wallet?.type || 'Bank',
    openingBalance: wallet?.openingBalance?.toString() || '0',
  }))
  const [error, setError] = useState('')
  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  const submit = (event) => {
    event.preventDefault()
    const openingBalance = parseMoney(form.openingBalance)
    if (!form.name.trim() || !form.emoji.trim() || !form.type.trim() || !/^#[0-9a-fA-F]{6}$/.test(form.color) || openingBalance < 0) {
      setError('Lengkapi nama, emoji, tipe, warna, dan saldo awal yang valid.')
      return
    }
    setError('')
    onSubmit({ ...form, name: form.name.trim(), emoji: form.emoji.trim(), type: form.type.trim(), openingBalance })
  }
  return <form className="space-y-3" onSubmit={submit}>
    <label><span className="field-label">Nama dompet</span><input className="field" name="name" value={form.name} onChange={update} placeholder="Contoh: BCA" /></label>
    <div className="grid grid-cols-2 gap-3"><label><span className="field-label">Emoji</span><input className="field" name="emoji" value={form.emoji} onChange={update} /></label><label><span className="field-label">Tipe</span><input className="field" name="type" value={form.type} onChange={update} placeholder="Bank" /></label></div>
    <div className="grid grid-cols-2 gap-3"><label><span className="field-label">Warna</span><input className="field h-12 p-1" type="color" name="color" value={form.color} onChange={update} /></label><label><span className="field-label">Saldo awal</span><input className="field" inputMode="numeric" name="openingBalance" value={form.openingBalance ? formatMoney(parseMoney(form.openingBalance)) : ''} onChange={(event) => setForm((current) => ({ ...current, openingBalance: String(parseMoney(event.target.value)) }))} /></label></div>
    {error && <p role="alert" className="rounded-2xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>}
    <div className="flex gap-2 pt-1"><Button type="button" variant="secondary" className="flex-1" disabled={submitting} onClick={onCancel}>Batal</Button><Button type="submit" className="flex-[2]" disabled={submitting}>{submitting ? 'Menyimpan…' : 'Simpan dompet'}</Button></div>
  </form>
}

export function WalletsPage() {
  const [wallets, setWallets] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const createKey = useRef(null)
  const loadDashboard = useFinanceStore((state) => state.loadDashboard)

  const load = useCallback(async () => {
    setStatus('loading')
    setError('')
    try {
      const nextWallets = await apiClient.listWallets()
      setWallets(nextWallets)
      setStatus('ready')
    } catch (requestError) {
      setError(errorText(requestError))
      setStatus('error')
    }
  }, [])
  useEffect(() => { void load() }, [load])

  const createWallet = async (value) => {
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      const fingerprint = JSON.stringify(value)
      if (createKey.current?.fingerprint !== fingerprint) createKey.current = { fingerprint, key: createIdempotencyKey() }
      await apiClient.createWallet(value, { idempotencyKey: createKey.current.key })
      createKey.current = null
      await Promise.all([load(), loadDashboard(today()).catch(() => undefined)])
      setShowForm(false)
    } catch (requestError) {
      setError(errorText(requestError))
    } finally {
      setSubmitting(false)
    }
  }
  const total = wallets.reduce((sum, wallet) => sum + wallet.currentBalance, 0)

  return <div className="page-content safe-bottom"><PageHeader title="Dompet" eyebrow="Akun kamu" /><section className="mb-6 rounded-5xl bg-ink p-6 text-white"><p className="mb-2 text-sm text-white/60">Total saldo aktif</p><p className="text-4xl font-black">{formatMoney(total)}</p></section>{status === 'loading' && <Card className="p-8 text-center"><p className="font-bold">Memuat dompet…</p><small className="text-muted">Mengambil akun dan saldo terbaru.</small></Card>}{status === 'error' && <Card className="p-8 text-center"><p className="font-bold">Dompet belum dapat dimuat</p><small className="text-muted">{error}</small><Button className="mt-4" onClick={() => void load()}>Coba lagi</Button></Card>}{status === 'ready' && <><div className="space-y-3">{wallets.length ? wallets.map((wallet) => <Link key={wallet.id} to={`/wallets/${wallet.id}`} className="surface flex items-center gap-4 p-4 transition hover:bg-panel"><span className="flex h-13 w-13 items-center justify-center rounded-2xl text-2xl" style={{ background: wallet.color }}>{wallet.emoji}</span><span className="min-w-0 flex-1"><b className="block text-base">{wallet.name}</b><small className="text-xs text-muted">{wallet.type}</small></span><span className="text-right"><b className="block text-sm">{formatMoney(wallet.currentBalance)}</b><ChevronRight className="ml-auto mt-1 text-neutral-300" size={17} /></span></Link>) : <Card className="p-8 text-center"><p className="font-bold">Belum ada dompet</p><small className="text-muted">Tambahkan akun pertama untuk mulai mencatat transaksi.</small></Card>}</div>{showForm ? <Card className="mt-5 p-4"><h2 className="mb-4 text-lg font-black">Tambah dompet</h2><WalletForm submitting={submitting} onSubmit={createWallet} onCancel={() => setShowForm(false)} /></Card> : <button type="button" className="mt-5 flex w-full items-center justify-center gap-2 rounded-3xl border border-dashed border-neutral-300 py-4 text-sm font-bold text-muted" onClick={() => setShowForm(true)}><Plus size={18} /> Tambah dompet</button>}</>}</div>
}

export function WalletDetailPage() {
  const { walletId } = useParams()
  const navigate = useNavigate()
  const categories = useFinanceStore((state) => state.categories)
  const loadDashboard = useFinanceStore((state) => state.loadDashboard)
  const [wallet, setWallet] = useState(null)
  const [history, setHistory] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [confirmingArchive, setConfirmingArchive] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async () => {
    setStatus('loading')
    setError('')
    try {
      const [nextWallet, transactions] = await Promise.all([apiClient.getWallet(walletId), listAllTransactions({ walletId })])
      setWallet(nextWallet)
      setHistory(transactions)
      setStatus('ready')
    } catch (requestError) {
      setError(errorText(requestError))
      setStatus('error')
    }
  }, [walletId])
  useEffect(() => { void load() }, [load])

  const save = async (value) => {
    if (!wallet || submitting) return
    setSubmitting(true)
    setError('')
    try {
      const updated = await apiClient.updateWallet(wallet.id, { ...value, revision: wallet.revision })
      setWallet(updated)
      await loadDashboard(today()).catch(() => undefined)
      setEditing(false)
    } catch (requestError) {
      setError(errorText(requestError))
    } finally {
      setSubmitting(false)
    }
  }
  const archive = async () => {
    if (!wallet || submitting) return
    setSubmitting(true)
    setError('')
    try {
      await apiClient.deleteWallet(wallet.id, wallet.revision)
      await loadDashboard(today()).catch(() => undefined)
      navigate('/wallets')
    } catch (requestError) {
      setError(errorText(requestError))
      setConfirmingArchive(false)
    } finally {
      setSubmitting(false)
    }
  }

  if (status === 'loading') return <div className="page-content"><PageHeader title="Memuat dompet" back /><p className="text-sm text-muted">Mengambil detail dompet dari server…</p></div>
  if (status === 'error' || !wallet) return <div className="page-content"><PageHeader title="Dompet tidak ditemukan" back /><p className="text-sm text-muted">{error || 'Dompet tidak tersedia.'}</p><Button className="mt-4" onClick={() => navigate('/wallets')}>Kembali ke dompet</Button></div>

  const balance = wallet.currentBalance
  return <div className="page-content safe-bottom"><PageHeader title={wallet.name} eyebrow={wallet.type} back action={<span className="flex h-10 w-10 items-center justify-center rounded-full" style={{ background: wallet.color }}>{wallet.emoji}</span>} /><section className="mb-7 rounded-5xl p-6" style={{ background: wallet.color }}><p className="mb-2 text-sm text-ink/60">Saldo tersedia</p><p className="text-4xl font-black">{formatMoney(balance)}</p><div className="mt-6 flex items-center gap-2 text-xs font-semibold"><Landmark size={15} /> Akun {wallet.type.toLowerCase()} aktif</div></section>{error && <p role="alert" className="mb-4 rounded-2xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>}{editing ? <Card className="mb-6 p-4"><h2 className="mb-4 text-lg font-black">Ubah dompet</h2><WalletForm wallet={wallet} submitting={submitting} onSubmit={save} onCancel={() => setEditing(false)} /></Card> : <Button variant="secondary" className="mb-6 w-full" onClick={() => setEditing(true)}><Pencil size={16} /> Ubah dompet</Button>}<div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-black">Riwayat transaksi</h2><Link to={`/transactions?walletId=${wallet.id}`} className="text-xs font-bold text-muted">Lihat ledger</Link></div><Card className="divide-y divide-line px-4">{history.length ? history.map((item) => <TransactionCard key={item.id} transaction={item} wallet={wallet} category={categories.find((category) => category.id === item.categoryId)} to={`/transactions/${item.id}/edit`} />) : <p className="py-8 text-center text-sm text-muted">Belum ada transaksi dari dompet ini.</p>}</Card>{!confirmingArchive ? <Button variant="ghost" className="mt-5 w-full text-red-600 hover:bg-red-50" disabled={submitting} onClick={() => setConfirmingArchive(true)}>Arsipkan dompet</Button> : <section className="mt-5 rounded-3xl border border-red-100 bg-red-50 p-4"><p className="font-bold text-red-800">Arsipkan dompet ini?</p><p className="mt-1 text-sm text-red-700">Dompet akan dihapus dari akun ini.</p><div className="mt-4 flex gap-2"><Button variant="secondary" className="flex-1" disabled={submitting} onClick={() => setConfirmingArchive(false)}>Batal</Button><Button className="flex-1 bg-red-600 text-white hover:bg-red-700" disabled={submitting} onClick={() => void archive()}>{submitting ? 'Mengarsipkan…' : 'Arsipkan'}</Button></div></section>}</div>
}
