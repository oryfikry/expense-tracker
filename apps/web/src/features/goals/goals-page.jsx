import { useCallback, useEffect, useRef, useState } from 'react'
import { CirclePlus, Pencil, PiggyBank, RefreshCw } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '../../components/ui/page-header'
import { Card } from '../../components/ui/card'
import { ProgressBar } from '../../components/ui/progress-bar'
import { Button } from '../../components/ui/button'
import { useFinanceStore } from '../../stores/finance-store'
import { apiClient, createIdempotencyKey } from '../../services/api/client'
import { formatMoney, parseMoney } from '../../domain/money'
import { formatDate } from '../../domain/dates'

const errorMessage = (error) => error?.detail || error?.message || 'Terjadi kendala. Coba lagi.'
const localCalendarDate = (now = new Date()) => {
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
const nextMonth = () => {
  const date = new Date()
  date.setMonth(date.getMonth() + 1, 1)
  return localCalendarDate(date)
}
const goalProgress = (goal) => Math.min(100, Math.round((goal.savedAmount / goal.targetAmount) * 100))

const cacheResources = (updates) => {
  const current = useFinanceStore.getState()
  current.setResources({
    wallets: current.wallets,
    categories: current.categories,
    transactions: current.transactions,
    goals: current.goals,
    assets: current.assets,
    ...updates,
  })
}

const cacheGoal = (goal) => {
  const current = useFinanceStore.getState()
  const hasGoal = current.goals.some((item) => item.id === goal.id)
  cacheResources({ goals: hasGoal ? current.goals.map((item) => item.id === goal.id ? goal : item) : [...current.goals, goal] })
}

function StatePanel({ title, text, action }) {
  return <section className="rounded-5xl border border-line bg-white p-7 text-center shadow-soft"><p className="text-lg font-black">{title}</p><p className="mt-2 text-sm text-muted">{text}</p>{action}</section>
}

export function GoalsPage() {
  const goals = useFinanceStore((state) => state.goals)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [pending, setPending] = useState(false)
  const createKey = useRef(null)

  const refreshGoals = useCallback(async () => {
    setStatus('loading')
    setError('')
    try {
      const nextGoals = await apiClient.listGoals()
      cacheResources({ goals: nextGoals })
      setStatus('ready')
      return nextGoals
    } catch (requestError) {
      setError(errorMessage(requestError))
      setStatus('error')
      throw requestError
    }
  }, [])

  useEffect(() => {
    refreshGoals().catch(() => undefined)
  }, [refreshGoals])

  const createGoal = async (input) => {
    setPending(true)
    setError('')
    try {
      const fingerprint = JSON.stringify(input)
      if (createKey.current?.fingerprint !== fingerprint) createKey.current = { fingerprint, key: createIdempotencyKey() }
      const created = await apiClient.createGoal(input, { idempotencyKey: createKey.current.key })
      createKey.current = null
      cacheGoal(created)
      setShowCreate(false)
      await refreshGoals()
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setPending(false)
    }
  }

  const savedTotal = goals.reduce((sum, goal) => sum + goal.savedAmount, 0)
  const initialLoad = status === 'loading' && goals.length === 0
  const loadFailed = status === 'error' && goals.length === 0

  return <div className="page-content safe-bottom">
    <PageHeader title="Tujuan" eyebrow="Untuk masa depan" />
    <section className="mb-6 rounded-5xl bg-lime p-6"><PiggyBank size={28} className="mb-5" /><p className="text-sm text-ink/65">Semua target disimpan</p><p className="mt-1 text-3xl font-black">{formatMoney(savedTotal)}</p></section>
    {initialLoad && <StatePanel title="Memuat tujuan…" text="Kami sedang mengambil target terbaru dari akunmu." />}
    {loadFailed && <StatePanel title="Tujuan belum dapat dimuat" text={error} action={<Button className="mt-5" type="button" onClick={() => refreshGoals().catch(() => undefined)}>Coba lagi</Button>} />}
    {!initialLoad && !loadFailed && goals.length === 0 && <StatePanel title="Belum ada tujuan" text="Buat target pertama untuk mulai melacak tabunganmu." />}
    {goals.length > 0 && <div className="space-y-3">{goals.map((goal) => <Link key={goal.id} to={`/goals/${goal.id}`} className="surface block p-5 transition hover:bg-panel"><div className="mb-4 flex items-center gap-3"><span className="text-3xl">{goal.emoji}</span><span className="min-w-0 flex-1"><b className="block text-base">{goal.name}</b><small className="text-xs text-muted">Target {formatDate(goal.deadline, { month: 'short', year: 'numeric' })}</small></span><span className="text-sm font-black">{goalProgress(goal)}%</span></div><ProgressBar value={goalProgress(goal)} barClassName="bg-ink" /><div className="mt-3 flex justify-between text-xs font-semibold text-muted"><span>{formatMoney(goal.savedAmount)}</span><span>{formatMoney(goal.targetAmount)}</span></div></Link>)}</div>}
    {error && !loadFailed && <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>}
    {showCreate ? <section className="mt-5 rounded-5xl border border-line bg-white p-5 shadow-soft"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-black">Tujuan baru</h2><Button type="button" variant="ghost" onClick={() => setShowCreate(false)}>Tutup</Button></div><GoalForm key="new-goal" pending={pending} onCancel={() => setShowCreate(false)} onSubmit={createGoal} /></section> : <button type="button" onClick={() => setShowCreate(true)} className="mt-5 flex w-full items-center justify-center gap-2 rounded-3xl border border-dashed border-neutral-300 py-4 text-sm font-bold text-muted"><CirclePlus size={18} /> Buat tujuan baru</button>}
  </div>
}

export function GoalDetailPage() {
  const { goalId } = useParams()
  const cachedGoal = useFinanceStore((state) => state.goals.find((item) => item.id === goalId))
  const loadDashboard = useFinanceStore((state) => state.loadDashboard)
  const dashboardDate = useFinanceStore((state) => state.dashboardDate)
  const [goal, setGoal] = useState(cachedGoal || null)
  const [status, setStatus] = useState(cachedGoal ? 'ready' : 'loading')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [editing, setEditing] = useState(false)
  const [archiveArmed, setArchiveArmed] = useState(false)
  const contributionKey = useRef(null)

  const loadGoal = useCallback(async () => {
    setStatus('loading')
    setError('')
    try {
      const nextGoal = await apiClient.getGoal(goalId)
      cacheGoal(nextGoal)
      setGoal(nextGoal)
      setStatus('ready')
      return nextGoal
    } catch (requestError) {
      setError(errorMessage(requestError))
      setStatus('error')
      throw requestError
    }
  }, [goalId])

  useEffect(() => {
    loadGoal().catch(() => undefined)
  }, [loadGoal])

  const refreshGoalsAndDashboard = async () => {
    const goals = await apiClient.listGoals()
    cacheResources({ goals })
    const refreshedGoal = goals.find((item) => item.id === goalId) || null
    setGoal(refreshedGoal)
    loadDashboard(dashboardDate || localCalendarDate()).catch(() => undefined)
    return refreshedGoal
  }

  const contribute = async (amount) => {
    if (!goal) return
    setPending(true)
    setError('')
    try {
      const fingerprint = JSON.stringify({ goalId: goal.id, amount, revision: goal.revision })
      if (contributionKey.current?.fingerprint !== fingerprint) contributionKey.current = { fingerprint, key: createIdempotencyKey() }
      const updatedGoal = await apiClient.contributeGoal(goal.id, { amount, revision: goal.revision }, { idempotencyKey: contributionKey.current.key })
      contributionKey.current = null
      cacheGoal(updatedGoal)
      setGoal(updatedGoal)
      await refreshGoalsAndDashboard()
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setPending(false)
    }
  }

  const updateGoal = async (input) => {
    if (!goal) return
    setPending(true)
    setError('')
    try {
      const updatedGoal = await apiClient.updateGoal(goal.id, { ...input, revision: goal.revision })
      cacheGoal(updatedGoal)
      setGoal(updatedGoal)
      setEditing(false)
      await refreshGoalsAndDashboard()
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setPending(false)
    }
  }

  const archiveGoal = async () => {
    if (!goal) return
    setPending(true)
    setError('')
    try {
      await apiClient.deleteGoal(goal.id, goal.revision)
      await refreshGoalsAndDashboard()
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setPending(false)
    }
  }

  if (status === 'loading' && !goal) return <div className="page-content"><PageHeader title="Tujuan" back /><StatePanel title="Memuat tujuan…" text="Kami sedang mengambil data terbaru." /></div>
  if (status === 'error' && !goal) return <div className="page-content"><PageHeader title="Tujuan" back /><StatePanel title="Tujuan belum dapat dimuat" text={error} action={<Button className="mt-5" type="button" onClick={() => loadGoal().catch(() => undefined)}>Coba lagi</Button>} /></div>
  if (!goal) return <div className="page-content"><PageHeader title="Tujuan tidak ditemukan" back /><Link className="text-sm font-bold underline" to="/goals">Kembali ke tujuan</Link></div>

  const remaining = Math.max(0, goal.targetAmount - goal.savedAmount)
  return <div className="page-content safe-bottom">
    <PageHeader title={goal.name} eyebrow="Tujuan keuangan" back action={<Button type="button" variant="secondary" className="min-h-10 px-3" onClick={() => { setEditing((value) => !value); setArchiveArmed(false) }}><Pencil size={16} /> Ubah</Button>} />
    {editing ? <section className="mb-6 rounded-5xl border border-line bg-white p-5 shadow-soft"><h2 className="mb-4 text-lg font-black">Ubah tujuan</h2><GoalForm key={goal.id} initialGoal={goal} pending={pending} onCancel={() => { setEditing(false); setArchiveArmed(false) }} onSubmit={updateGoal} />{archiveArmed ? <div className="mt-4 rounded-2xl bg-red-50 p-3"><p className="text-xs font-medium text-red-700">Arsipkan tujuan ini? Data tidak akan lagi muncul di daftar aktif.</p><div className="mt-3 flex gap-2"><Button type="button" variant="secondary" className="flex-1" onClick={() => setArchiveArmed(false)}>Batal</Button><Button type="button" className="flex-1 bg-red-600 text-white hover:bg-red-700" disabled={pending} onClick={archiveGoal}>Arsipkan sekarang</Button></div></div> : <button type="button" className="mt-4 text-sm font-bold text-red-700" onClick={() => setArchiveArmed(true)}>Arsipkan tujuan</button>}</section> : <><section className="mb-6 rounded-5xl p-7 text-center" style={{ background: goal.color }}><span className="text-5xl">{goal.emoji}</span><p className="mt-5 text-sm text-ink/60">Dana terkumpul</p><p className="mt-1 text-4xl font-black">{formatMoney(goal.savedAmount)}</p><p className="mt-2 text-sm text-ink/65">dari {formatMoney(goal.targetAmount)}</p><ProgressBar className="mt-6 bg-white/70" barClassName="bg-ink" value={goalProgress(goal)} /><p className="mt-3 text-xs font-bold">{goalProgress(goal)}% tercapai</p></section><Card className="mb-6 grid grid-cols-2 divide-x divide-line p-0"><div className="p-4"><small className="text-muted">Sisa target</small><b className="mt-1 block text-sm">{formatMoney(remaining)}</b></div><div className="p-4"><small className="text-muted">Tenggat</small><b className="mt-1 block text-sm">{formatDate(goal.deadline)}</b></div></Card><section className="mb-6 rounded-4xl bg-panel p-4"><p className="text-sm font-black">Pelacakan tanpa memindahkan uang</p><p className="mt-1 text-xs leading-relaxed text-muted">Tambah tabungan hanya memperbarui progres tujuan. Saldo dompet dan transaksi tidak diubah.</p></section><h2 className="mb-3 text-lg font-black">Tambah tabungan</h2><div className="grid grid-cols-3 gap-2">{[50000, 100000, 250000].filter((amount) => amount <= remaining).map((amount) => <Button key={amount} type="button" variant="secondary" disabled={pending || remaining === 0} onClick={() => contribute(amount)}>{pending ? <RefreshCw className="animate-spin" size={16} /> : `+${formatMoney(amount)}`}</Button>)}{remaining > 0 && remaining < 50000 && <Button type="button" variant="secondary" disabled={pending} onClick={() => contribute(remaining)}>{pending ? <RefreshCw className="animate-spin" size={16} /> : `+${formatMoney(remaining)}`}</Button>}</div></>}
    {error && <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>}
  </div>
}

function GoalForm({ initialGoal, onSubmit, onCancel, pending }) {
  const [form, setForm] = useState({
    name: initialGoal?.name || '',
    emoji: initialGoal?.emoji || '🎯',
    targetAmount: initialGoal?.targetAmount?.toString() || '',
    savedAmount: initialGoal?.savedAmount?.toString() || '0',
    deadline: initialGoal?.deadline || nextMonth(),
    color: initialGoal?.color || '#C8FF00',
  })
  const [validationError, setValidationError] = useState('')
  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  const submit = (event) => {
    event.preventDefault()
    const targetAmount = parseMoney(form.targetAmount)
    const savedAmount = parseMoney(form.savedAmount)
    if (!form.name.trim() || !form.emoji.trim() || !targetAmount || !form.deadline) { setValidationError('Lengkapi nama, emoji, target, dan tenggat terlebih dahulu.'); return }
    if (savedAmount > targetAmount) { setValidationError('Dana terkumpul tidak boleh melebihi target.'); return }
    setValidationError('')
    onSubmit({ name: form.name.trim(), emoji: form.emoji.trim(), targetAmount, savedAmount, deadline: form.deadline, color: form.color })
  }
  const moneyInput = (name, value, label) => <label><span className="field-label">{label}</span><input className="field text-lg font-black" name={name} inputMode="numeric" value={value ? formatMoney(parseMoney(value)) : ''} onChange={(event) => setForm((current) => ({ ...current, [name]: String(parseMoney(event.target.value)) }))} placeholder="Rp0" /></label>

  return <form onSubmit={submit} className="space-y-4"><div className="grid grid-cols-[1fr_5rem] gap-3"><label><span className="field-label">Nama tujuan</span><input className="field" name="name" value={form.name} onChange={update} placeholder="Contoh: Dana darurat" /></label><label><span className="field-label">Emoji</span><input className="field text-center text-xl" name="emoji" value={form.emoji} onChange={update} /></label></div><div className="grid grid-cols-2 gap-3">{moneyInput('targetAmount', form.targetAmount, 'Target')}{moneyInput('savedAmount', form.savedAmount, 'Sudah terkumpul')}</div><div className="grid grid-cols-[1fr_4.5rem] gap-3"><label><span className="field-label">Tenggat</span><input className="field" type="date" name="deadline" value={form.deadline} onChange={update} /></label><label><span className="field-label">Warna</span><input className="field h-11 p-1" type="color" name="color" value={form.color} onChange={update} /></label></div>{validationError && <p role="alert" className="rounded-2xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{validationError}</p>}<div className="flex gap-2 pt-2"><Button type="button" variant="secondary" className="flex-1" onClick={onCancel}>Batal</Button><Button type="submit" className="flex-[2]" disabled={pending}>{pending ? 'Menyimpan…' : 'Simpan tujuan'}</Button></div></form>
}
