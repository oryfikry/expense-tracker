import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { PageHeader } from '../../components/ui/page-header'
import { TransactionForm } from '../../components/finance/transaction-form'
import { Button } from '../../components/ui/button'
import { useFinanceStore } from '../../stores/finance-store'
import { apiClient, createIdempotencyKey } from '../../services/api/client'
import { today } from '../../domain/dates'

const errorText = (error) => error?.problem?.detail || error?.message || 'Perubahan belum dapat disimpan. Coba lagi.'

export function TransactionFormPage() {
  const { transactionId } = useParams()
  const navigate = useNavigate()
  const { wallets, categories, loadDashboard } = useFinanceStore()
  const [transaction, setTransaction] = useState(null)
  const [status, setStatus] = useState(transactionId ? 'loading' : 'ready')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const createKey = useRef(null)

  useEffect(() => {
    loadDashboard(today()).catch(() => undefined)
  }, [loadDashboard])

  useEffect(() => {
    if (!transactionId) {
      setTransaction(null)
      setStatus('ready')
      return undefined
    }
    let active = true
    setStatus('loading')
    setError('')
    apiClient.getTransaction(transactionId).then((result) => {
      if (!active) return
      setTransaction(result)
      setStatus('ready')
    }).catch((requestError) => {
      if (!active) return
      setError(errorText(requestError))
      setStatus('error')
    })
    return () => { active = false }
  }, [transactionId])

  const refreshFinance = () => loadDashboard(today()).catch(() => undefined)
  const submit = async (value) => {
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      if (transaction) {
        await apiClient.updateTransaction(transaction.id, { ...value, revision: transaction.revision })
      } else {
        createKey.current ||= createIdempotencyKey()
        await apiClient.createTransaction(value, { idempotencyKey: createKey.current })
      }
      await refreshFinance()
      navigate(transaction ? '/transactions' : '/')
    } catch (requestError) {
      setError(errorText(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  const remove = async () => {
    if (!transaction || submitting) return
    setSubmitting(true)
    setError('')
    try {
      await apiClient.deleteTransaction(transaction.id, transaction.revision)
      await refreshFinance()
      navigate('/transactions')
    } catch (requestError) {
      setError(errorText(requestError))
      setConfirmingDelete(false)
    } finally {
      setSubmitting(false)
    }
  }

  if (status === 'loading') return <div className="page-content"><PageHeader title="Memuat transaksi" back /><p className="text-sm text-muted">Mengambil transaksi dari server…</p></div>
  if (status === 'error') return <div className="page-content"><PageHeader title="Transaksi tidak ditemukan" back /><p className="text-sm text-muted">{error}</p><Button className="mt-4" onClick={() => navigate('/transactions')}>Kembali ke transaksi</Button></div>

  return <div className="page-content safe-bottom">
    <PageHeader title={transaction ? 'Ubah transaksi' : 'Catat transaksi'} eyebrow={transaction ? 'Perbarui catatan' : 'Tambahkan aktivitas'} back />
    <TransactionForm initialValue={transaction} wallets={wallets} categories={categories} onSubmit={submit} submitting={submitting} submitLabel={transaction ? 'Simpan perubahan' : 'Simpan transaksi'} onCancel={() => navigate(-1)} />
    {error && <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>}
    {transaction && !confirmingDelete && <Button variant="ghost" className="mt-5 w-full text-red-600 hover:bg-red-50" disabled={submitting} onClick={() => setConfirmingDelete(true)}>Hapus transaksi</Button>}
    {transaction && confirmingDelete && <section className="mt-5 rounded-3xl border border-red-100 bg-red-50 p-4"><p className="font-bold text-red-800">Hapus transaksi ini?</p><p className="mt-1 text-sm text-red-700">Tindakan ini tidak dapat dibatalkan.</p><div className="mt-4 flex gap-2"><Button variant="secondary" className="flex-1" disabled={submitting} onClick={() => setConfirmingDelete(false)}>Batal</Button><Button className="flex-1 bg-red-600 text-white hover:bg-red-700" disabled={submitting} onClick={() => void remove()}>{submitting ? 'Menghapus…' : 'Hapus'}</Button></div></section>}
  </div>
}
