import { useCallback, useEffect, useState } from 'react'
import { Pencil } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PageHeader } from '../../components/ui/page-header'
import { Card } from '../../components/ui/card'
import { ProgressBar } from '../../components/ui/progress-bar'
import { Button } from '../../components/ui/button'
import { apiClient } from '../../services/api/client'
import { useFinanceStore } from '../../stores/finance-store'
import { formatMoney, parseMoney } from '../../domain/money'
import { daysInMonth, today } from '../../domain/dates'

const errorText = (error) => error?.problem?.detail || error?.message || 'Data budget belum dapat dimuat. Coba lagi.'
const periodBounds = (period) => ({ from: `${period}-01`, to: `${period}-${String(daysInMonth(period)).padStart(2, '0')}` })

function monthLabel(period) {
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date(`${period}-01T12:00:00`))
}

export function BudgetsPage() {
  const [budgetPeriod, setBudgetPeriod] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    setStatus('loading')
    setError('')
    try {
      setBudgetPeriod(await apiClient.getBudgetPeriod(today()))
      setStatus('ready')
    } catch (requestError) {
      setError(errorText(requestError))
      setStatus('error')
    }
  }, [])
  useEffect(() => { void load() }, [load])

  if (status === 'loading') return <div className="page-content safe-bottom"><PageHeader title="Budget" eyebrow="Memuat…" /><Card className="p-8 text-center"><p className="font-bold">Memuat budget…</p><small className="text-muted">Mengambil ringkasan terbaru dari server.</small></Card></div>
  if (status === 'error' || !budgetPeriod) return <div className="page-content safe-bottom"><PageHeader title="Budget" /><Card className="p-8 text-center"><p className="font-bold">Budget belum dapat dimuat</p><small className="text-muted">{error}</small><Button className="mt-4" onClick={() => void load()}>Coba lagi</Button></Card></div>

  const budgets = budgetPeriod.categories.filter((item) => item.monthlyBudget !== null)
  return <div className="page-content safe-bottom"><PageHeader title="Budget" eyebrow={monthLabel(budgetPeriod.period)} /><section className="mb-6 rounded-5xl bg-ink p-6 text-white"><p className="mb-2 text-sm text-white/60">Total pengeluaran</p><p className="text-4xl font-black">{formatMoney(budgetPeriod.spend)}</p><div className="mt-6 flex justify-between text-sm"><span className="text-white/65">dari {formatMoney(budgetPeriod.monthlyBudget)}</span><span className="font-bold text-lime">{budgetPeriod.spendPercent}% digunakan</span></div><ProgressBar className="mt-3 bg-white/15" barClassName="bg-lime" value={budgetPeriod.spendPercent} /></section><h2 className="mb-3 text-lg font-black">Kategori pengeluaran</h2><div className="space-y-3">{budgets.length ? budgets.map((category) => <Link key={category.id} to={`/budgets/${category.id}`} className="surface block p-4 transition hover:bg-panel"><div className="mb-4 flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl text-xl" style={{ background: category.color }}>{category.emoji}</span><span className="min-w-0 flex-1"><b className="block">{category.name}</b><small className="text-xs text-muted">{formatMoney(category.spend)} dari {formatMoney(category.monthlyBudget || 0)}</small></span><span className="text-sm font-black">{category.spendPercent}%</span></div><ProgressBar value={category.spendPercent} barClassName={category.spend > (category.monthlyBudget || 0) ? 'bg-red-500' : 'bg-lime'} /></Link>) : <Card className="p-8 text-center"><p className="font-bold">Belum ada budget kategori</p><small className="text-muted">Atur batas pada kategori pengeluaran untuk melihat progres.</small></Card>}</div></div>
}

export function BudgetCategoryPage() {
  const { categoryId } = useParams()
  const navigate = useNavigate()
  const loadDashboard = useFinanceStore((state) => state.loadDashboard)
  const [category, setCategory] = useState(null)
  const [budgetPeriod, setBudgetPeriod] = useState(null)
  const [history, setHistory] = useState({ items: [], nextCursor: null })
  const [status, setStatus] = useState('loading')
  const [historyStatus, setHistoryStatus] = useState('idle')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const load = useCallback(async () => {
    setStatus('loading')
    setError('')
    try {
      const [nextBudgetPeriod, nextCategory] = await Promise.all([apiClient.getBudgetPeriod(today()), apiClient.getCategory(categoryId)])
      const page = await apiClient.listTransactions({ ...periodBounds(nextBudgetPeriod.period), categoryId, kind: 'expense', limit: 50 })
      setBudgetPeriod(nextBudgetPeriod)
      setCategory(nextCategory)
      setHistory(page)
      setValue(String(nextCategory.monthlyBudget || 0))
      setStatus('ready')
    } catch (requestError) {
      setError(errorText(requestError))
      setStatus('error')
    }
  }, [categoryId])
  useEffect(() => { void load() }, [load])

  const loadMore = async () => {
    if (!budgetPeriod || !history.nextCursor || historyStatus === 'loading') return
    setHistoryStatus('loading')
    setError('')
    try {
      const page = await apiClient.listTransactions({ ...periodBounds(budgetPeriod.period), categoryId, kind: 'expense', limit: 50, cursor: history.nextCursor })
      setHistory((current) => ({ items: [...current.items, ...page.items], nextCursor: page.nextCursor }))
    } catch (requestError) {
      setError(errorText(requestError))
    } finally {
      setHistoryStatus('idle')
    }
  }

  const save = async () => {
    if (!category || submitting) return
    const monthlyBudget = parseMoney(value)
    setSubmitting(true)
    setError('')
    try {
      const updated = await apiClient.updateCategoryBudget(category.id, { monthlyBudget, revision: category.revision })
      setCategory(updated)
      await Promise.all([loadDashboard(today()).catch(() => undefined), load()])
      setEditing(false)
    } catch (requestError) {
      setError(errorText(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  if (status === 'loading') return <div className="page-content"><PageHeader title="Memuat kategori" back /><p className="text-sm text-muted">Mengambil budget kategori dari server…</p></div>
  if (status === 'error' || !category || !budgetPeriod) return <div className="page-content"><PageHeader title="Kategori tidak ditemukan" back /><p className="text-sm text-muted">{error || 'Kategori tidak tersedia.'}</p><Button className="mt-4" onClick={() => navigate('/budgets')}>Kembali ke budget</Button></div>

  const spent = budgetPeriod.categories.find((item) => item.id === category.id)?.spend ?? 0
  const limit = category.monthlyBudget || 0
  const usedPercent = limit > 0 ? Math.min(100, Math.max(0, Math.round((spent / limit) * 100))) : 0
  return <div className="page-content safe-bottom"><PageHeader title={category.name} eyebrow={`Budget ${monthLabel(budgetPeriod.period)}`} back action={<span className="flex h-10 w-10 items-center justify-center rounded-full text-lg" style={{ background: category.color }}>{category.emoji}</span>} /><Card className="mb-6 p-5"><div className="mb-6 flex justify-between"><span><p className="text-xs text-muted">Telah digunakan</p><p className="mt-1 text-3xl font-black">{formatMoney(spent)}</p></span><span className="text-right"><p className="text-xs text-muted">Batas budget</p><p className="mt-1 font-bold">{formatMoney(limit)}</p></span></div><ProgressBar value={usedPercent} barClassName={spent > limit ? 'bg-red-500' : 'bg-lime'} /><p className="mt-3 text-xs text-muted">{usedPercent}% budget terpakai</p></Card>{error && <p role="alert" className="mb-4 rounded-2xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>}<section className="mb-7"><div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-black">Batas kategori</h2><button type="button" onClick={() => setEditing((current) => !current)} className="flex items-center gap-1 text-xs font-bold"><Pencil size={14} /> Ubah</button></div>{editing ? <Card className="p-4"><label className="field-label">Batas baru</label><input className="field mb-3 text-xl font-black" inputMode="numeric" value={value ? formatMoney(parseMoney(value)) : ''} onChange={(event) => setValue(String(parseMoney(event.target.value)))} /><Button className="w-full" disabled={submitting} onClick={() => void save()}>{submitting ? 'Menyimpan…' : 'Simpan batas'}</Button></Card> : <Card className="flex items-center gap-3 p-4"><span className="flex h-11 w-11 items-center justify-center rounded-2xl text-xl" style={{ background: category.color }}>{category.emoji}</span><span className="min-w-0 flex-1"><b className="block">{category.name}</b><small className="text-xs text-muted">Alokasi bulanan</small></span><b>{formatMoney(limit)}</b></Card>}</section><h2 className="mb-3 text-lg font-black">Transaksi kategori ini</h2><Card className="divide-y divide-line px-4">{history.items.length ? history.items.map((item) => <div key={item.id} className="flex items-center justify-between py-3"><span><b className="block text-sm">{item.title}</b><small className="text-xs text-muted">{item.date}</small></span><b className="text-sm">−{formatMoney(item.amount)}</b></div>) : <p className="py-8 text-center text-sm text-muted">Belum ada transaksi pada periode ini.</p>}</Card>{history.nextCursor && <button type="button" className="mt-3 w-full rounded-2xl border border-line bg-white py-3 text-sm font-bold hover:bg-panel disabled:opacity-60" disabled={historyStatus === 'loading'} onClick={() => void loadMore()}>{historyStatus === 'loading' ? 'Memuat…' : 'Muat transaksi berikutnya'}</button>}</div>
}
