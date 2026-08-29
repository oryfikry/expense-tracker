import { useEffect, useState } from 'react'
import { Search, SlidersHorizontal } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/ui/page-header'
import { Card } from '../../components/ui/card'
import { TransactionCard } from '../../components/finance/transaction-card'
import { useFinanceStore } from '../../stores/finance-store'
import { apiClient } from '../../services/api/client'
import { groupedTransactions } from '../../domain/calculations'
import { formatDay, today } from '../../domain/dates'

const errorText = (error) => error?.problem?.detail || error?.message || 'Data transaksi belum dapat dimuat. Coba lagi.'

export function TransactionsPage() {
  const [params, setParams] = useSearchParams()
  const wallets = useFinanceStore((state) => state.wallets)
  const categories = useFinanceStore((state) => state.categories)
  const loadDashboard = useFinanceStore((state) => state.loadDashboard)
  const [page, setPage] = useState({ items: [], nextCursor: null })
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const query = params.get('q') || ''
  const walletId = params.get('walletId') || ''
  const cursor = params.get('cursor') || ''
  const refreshToken = params.get('_refresh') || ''

  const setParam = (key, value) => {
    const next = new URLSearchParams(params)
    value ? next.set(key, value) : next.delete(key)
    if (key !== 'cursor') next.delete('cursor')
    setParams(next)
  }

  useEffect(() => {
    loadDashboard(today()).catch(() => undefined)
  }, [loadDashboard])

  useEffect(() => {
    let active = true
    setStatus('loading')
    setError('')
    apiClient.listTransactions({
      limit: 50,
      cursor: cursor || undefined,
      walletId: walletId || undefined,
      query: query.trim() || undefined,
    }).then((result) => {
      if (!active) return
      setPage(result)
      setStatus('ready')
    }).catch((requestError) => {
      if (!active) return
      setError(errorText(requestError))
      setStatus('error')
    })
    return () => { active = false }
  }, [cursor, query, refreshToken, walletId])

  const groups = groupedTransactions(page.items)
  const retry = () => {
    const next = new URLSearchParams(params)
    next.set('_refresh', String(Date.now()))
    setParams(next, { replace: true })
  }
  const loadNextPage = () => setParam('cursor', page.nextCursor)

  return <div className="page-content safe-bottom">
    <PageHeader title="Transaksi" eyebrow="Semua aktivitas" />
    <label className="relative mb-3 block"><Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" size={18} /><input className="field pl-11" value={query} onChange={(event) => setParam('q', event.target.value)} placeholder="Cari transaksi" /></label>
    <div className="mb-6 flex gap-2 overflow-x-auto pb-1 hide-scrollbar"><button type="button" className={`chip ${!walletId ? 'border-ink bg-ink text-white' : ''}`} onClick={() => setParam('walletId', '')}>Semua</button>{wallets.map((wallet) => <button type="button" key={wallet.id} onClick={() => setParam('walletId', wallet.id)} className={`chip ${walletId === wallet.id ? 'border-ink bg-ink text-white' : ''}`}>{wallet.emoji} {wallet.name}</button>)}<button type="button" className="chip" aria-label="Filter lanjutan"><SlidersHorizontal size={14} /></button></div>
    {status === 'loading' && <Card className="p-8 text-center"><p className="font-bold">Memuat transaksi…</p><small className="text-muted">Mengambil aktivitas terbaru dari server.</small></Card>}
    {status === 'error' && <Card className="p-8 text-center"><p className="font-bold">Transaksi belum dapat dimuat</p><small className="text-muted">{error}</small><button type="button" className="mt-4 rounded-2xl bg-ink px-4 py-2 text-sm font-bold text-white" onClick={retry}>Coba lagi</button></Card>}
    {status === 'ready' && <div className="space-y-6">{groups.length ? groups.map(([date, items]) => <section key={date}><h2 className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted">{formatDay(date)}</h2><Card className="divide-y divide-line px-4">{items.map((item) => <TransactionCard key={item.id} transaction={item} wallet={wallets.find((wallet) => wallet.id === item.walletId)} category={categories.find((category) => category.id === item.categoryId)} to={`/transactions/${item.id}/edit`} />)}</Card></section>) : <Card className="p-8 text-center"><p className="font-bold">Tidak ada transaksi</p><small className="text-muted">Coba kata kunci atau filter lain.</small></Card>}{page.nextCursor && <button type="button" className="w-full rounded-2xl border border-line bg-white py-3 text-sm font-bold hover:bg-panel" onClick={loadNextPage}>Muat transaksi berikutnya</button>}</div>}
  </div>
}
