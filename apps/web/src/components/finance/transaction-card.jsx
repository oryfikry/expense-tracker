import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatMoney } from '../../domain/money'

export function TransactionCard({ transaction, wallet, category, to, compact = false }) {
  const walletName = wallet?.name || transaction.walletName || 'Dompet'
  const categoryName = category?.name || transaction.categoryName || 'Tanpa kategori'
  const body = <div className={`flex items-center gap-3 ${compact ? 'py-2' : 'py-3'}`}><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-xl" style={{ background: category?.color || '#f1f1ee' }}>{category?.emoji || '✦'}</span><span className="min-w-0 flex-1"><b className="block truncate text-sm">{transaction.title}</b><small className="block truncate text-xs text-muted">{categoryName} · {walletName}</small></span><span className={`shrink-0 text-right text-sm font-black ${transaction.kind === 'income' ? 'text-emerald-600' : 'text-ink'}`}>{transaction.kind === 'income' ? '+' : '−'}{formatMoney(transaction.amount)}</span>{to && <ChevronRight className="shrink-0 text-neutral-300" size={17} />}</div>
  return to ? <Link to={to} className="block rounded-2xl px-1 transition hover:bg-panel">{body}</Link> : body
}
