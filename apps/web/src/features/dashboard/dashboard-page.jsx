import { useEffect } from 'react'
import { ArrowLeftRight, BookOpen, ChevronRight, Landmark, LockKeyhole, Megaphone, Moon, PieChart, ReceiptText, Settings2, Target, WalletCards, Zap } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ProgressBar } from '../../components/ui/progress-bar'
import { TransactionCard } from '../../components/finance/transaction-card'
import { useFinanceStore } from '../../stores/finance-store'
import { useAuthStore } from '../../stores/auth-store'
import { formatCompactMoney, formatMoney } from '../../domain/money'

const menuItems = [
  { to: '/budgets', label: 'Budget', icon: PieChart },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/assets', label: 'Aset', icon: Landmark },
  { to: '/wallets', label: 'Dompet', icon: WalletCards },
  { to: '/transactions', label: 'Transaksi', icon: ArrowLeftRight },
  { to: '/transactions/new', label: 'Catat', icon: ReceiptText },
]

const localCalendarDate = (now = new Date()) => {
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function DashboardPage() {
  const { dashboard, dashboardStatus, dashboardError, loadDashboard, wallets, categories } = useFinanceStore()
  const user = useAuthStore((state) => state.user)
  const date = localCalendarDate()
  const firstName = user?.displayName?.split(' ')[0] || 'Kamu'

  useEffect(() => {
    loadDashboard(date).catch(() => undefined)
  }, [date, loadDashboard])

  const retry = () => loadDashboard(date).catch(() => undefined)
  const isEmpty = dashboard && dashboard.recentTransactions.length === 0 && dashboard.monthlyIncome === 0 && dashboard.monthlyExpense === 0 && dashboard.monthlyBudget === 0

  return <div className="page-content safe-bottom pt-0">
    <DashboardHeader />
    <section className="mb-8 pt-8">
      <h1 className="text-[2.65rem] font-black leading-none tracking-[-0.06em]">Dashboard</h1>
      <p className="mt-3 text-[1.35rem] font-medium tracking-tight text-muted">{timeGreeting()}, {firstName} <span aria-hidden="true">{greetingEmoji()}</span></p>
    </section>
    {dashboardStatus === 'loading' && !dashboard && <StatePanel title="Memuat ringkasan keuangan…" text="Kami sedang mengambil data terbaru dari akunmu." />}
    {dashboardStatus === 'error' && !dashboard && <StatePanel title="Dashboard belum dapat dimuat" text={dashboardError?.detail || dashboardError?.message || 'Periksa koneksi kamu, lalu coba lagi.'} action={<button type="button" onClick={retry} className="mt-5 rounded-2xl bg-ink px-4 py-2.5 text-sm font-bold text-white">Coba lagi</button>} />}
    {dashboard && <>
      <TodaySummary summary={dashboard} />
      <PrimaryMenu />
      <ExpenseProgress summary={dashboard} />
      {isEmpty && <StatePanel title="Belum ada aktivitas keuangan" text="Catat transaksi pertamamu untuk melihat ringkasan dan progres di sini." />}
      {dashboard.recentTransactions.length > 0 && <RecentTransactions recent={dashboard.recentTransactions} wallets={wallets} categories={categories} />}
    </>}
  </div>
}

function StatePanel({ title, text, action }) {
  return <section className="mb-7 rounded-[2.8rem] border border-line bg-white p-7 text-center shadow-soft"><p className="text-lg font-black tracking-tight">{title}</p><p className="mt-2 text-sm text-muted">{text}</p>{action}</section>
}

function DashboardHeader() {
  return <header className="-mx-5 flex items-center justify-between border-b border-line px-5 py-5">
    <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-lime text-[1.85rem] font-black tracking-tighter">B.</span><span className="text-[2rem] font-black tracking-[-0.06em]">Budgdt.</span></div>
    <div className="flex items-center gap-2 text-ink" aria-label="Status aplikasi">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-panel" aria-label="Panduan"><BookOpen size={24} /></span>
      <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-panel" aria-label="Satu notifikasi"><Megaphone size={24} /><span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-black text-white">1</span></span>
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-panel" aria-label="Mode terang"><Moon size={24} /></span>
    </div>
  </header>
}

function TodaySummary({ summary }) {
  const status = summary.monthlyBudget === 0
    ? 'Atur budget bulanan untuk melihat batas harianmu.'
    : summary.dailyExpense === 0
      ? 'Superrrr! Belum ada pengeluaran hari ini.'
      : summary.dailyExpense <= summary.dailyAllowance
        ? 'Terkendali! Kamu masih dalam batas harian.'
        : 'Pelan-pelan, pengeluaran hari ini melewati batas.'

  return <section className="mb-7 overflow-hidden rounded-[2.8rem] bg-[#141511] px-6 py-7 text-white shadow-[0_22px_45px_rgba(20,21,17,0.15)]">
    <div className="flex items-center gap-3 text-lime"><Zap size={24} fill="currentColor" /><p className="text-xs font-black uppercase tracking-[0.24em]">Sekilas Hari Ini</p></div>
    <div className="mt-7 flex items-center gap-3"><p className="min-w-0 truncate text-[2.45rem] font-black leading-none tracking-[-0.06em]">{formatMoney(summary.dailyAllowance)}</p><LockKeyhole className="shrink-0 text-neutral-400" size={28} /></div>
    <p className="mt-5 text-lg font-bold text-neutral-300"><span aria-hidden="true">☝️</span> budget harian yang tersisa</p>
    <div className="mt-8 grid grid-cols-2 gap-5">
      <AmountLabel label="Pemasukan" amount={summary.dailyIncome} className="text-lime" />
      <AmountLabel label="Pengeluaran" amount={summary.dailyExpense} className="text-pink-400" />
    </div>
    <ProgressBar value={summary.daySpendPercent} className="mt-8 h-2.5 bg-white/10" barClassName={summary.dailyExpense > summary.dailyAllowance ? 'bg-pink-400' : 'bg-lime'} />
    <p className="mt-5 text-center text-sm font-semibold italic text-neutral-400">{status}</p>
  </section>
}

function AmountLabel({ label, amount, className }) {
  return <div><p className="text-[11px] font-black uppercase tracking-[0.18em] text-neutral-500">{label}</p><p className={`mt-3 text-xl font-black tracking-tight ${className}`}>{formatMoney(amount)}</p></div>
}

function PrimaryMenu() {
  return <section className="mb-7 rounded-[2.8rem] border border-line bg-white px-5 py-6 shadow-soft">
    <div className="mb-7 flex items-center justify-between"><h2 className="text-[1.75rem] font-black tracking-[-0.05em]">Menu Utama</h2><Link to="/budgets" className="flex items-center gap-1.5 text-sm font-semibold text-muted"><Settings2 size={18} /> Ubah</Link></div>
    <div className="grid grid-cols-4 gap-x-2 gap-y-6">{menuItems.map(({ to, label, icon: Icon }) => <Link key={to} to={to} className="group flex min-w-0 flex-col items-center gap-2.5 text-center"><span className="flex h-[3.75rem] w-[3.75rem] items-center justify-center rounded-full bg-panel text-neutral-500 transition group-hover:bg-lime group-hover:text-ink group-active:scale-95"><Icon size={26} strokeWidth={2.2} /></span><span className="truncate text-xs font-bold tracking-tight">{label}</span></Link>)}</div>
  </section>
}

function ExpenseProgress({ summary }) {
  const progress = (summary.day / summary.daysInPeriod) * 100
  const radius = 40
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - progress / 100)

  return <section className="mb-7 rounded-[2.8rem] border border-line bg-white p-6 shadow-soft">
    <div className="flex items-center justify-between"><h2 className="text-[1.65rem] font-black tracking-[-0.05em]">Progres Pengeluaran</h2><Link to="/budgets" className="flex items-center gap-0.5 text-xs font-bold text-muted">Detail <ChevronRight size={16} /></Link></div>
    <div className="mt-6 flex items-center gap-5">
      <div className="relative grid h-28 w-28 shrink-0 place-items-center"><svg className="h-full w-full -rotate-90" viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r={radius} fill="none" stroke="#ededeb" strokeWidth="9" /><circle cx="48" cy="48" r={radius} fill="none" stroke="#c8ff00" strokeLinecap="round" strokeWidth="9" strokeDasharray={circumference} strokeDashoffset={offset} /></svg><span className="absolute text-center"><small className="block text-[10px] font-black uppercase tracking-[0.12em] text-muted">Hari</small><b className="text-2xl font-black">{summary.day}</b></span></div>
      <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-muted">Bulan berjalan</p><p className="mt-1 truncate text-xl font-black tracking-tight">{formatCompactMoney(summary.monthlyExpense)}</p><p className="mt-1 text-xs font-medium text-muted">dari {formatCompactMoney(summary.monthlyBudget)} budget</p><p className={`mt-4 text-sm font-bold ${summary.remainingBudget < 0 ? 'text-pink-600' : 'text-emerald-600'}`}>{summary.remainingBudget < 0 ? `${formatCompactMoney(Math.abs(summary.remainingBudget))} melebihi budget` : `${formatCompactMoney(summary.remainingBudget)} tersisa`}</p></div>
    </div>
    <div className="mt-6"><div className="mb-2 flex justify-between text-xs font-bold"><span>{summary.spendPercent}% terpakai</span><span>{summary.remainingDays} hari tersisa</span></div><ProgressBar value={summary.spendPercent} className="h-2.5" /></div>
  </section>
}

function RecentTransactions({ recent, wallets, categories }) {
  return <section><div className="mb-3 flex items-center justify-between"><h2 className="text-xl font-black tracking-[-0.04em]">Transaksi Terbaru</h2><Link to="/transactions" className="flex items-center gap-0.5 text-xs font-bold text-muted">Lihat semua <ChevronRight size={15} /></Link></div><div className="rounded-4xl border border-line bg-white px-4 shadow-soft">{recent.map((item) => <TransactionCard key={item.id} compact transaction={item} wallet={wallets.find((wallet) => wallet.id === item.walletId)} category={categories.find((category) => category.id === item.categoryId)} to={`/transactions/${item.id}/edit`} />)}</div></section>
}

function timeGreeting() {
  const hour = new Date().getHours()
  if (hour < 11) return 'Selamat pagi'
  if (hour < 15) return 'Halo'
  if (hour < 18) return 'Selamat sore'
  return 'Selamat malam'
}

function greetingEmoji() {
  const hour = new Date().getHours()
  return hour < 15 ? '☀️' : hour < 18 ? '🌤️' : '🌙'
}
