import { useState } from 'react'
import { formatMoney, parseMoney } from '../../domain/money'
import { today } from '../../domain/dates'
import { Button } from '../ui/button'

export function TransactionForm({ initialValue, wallets, categories, onSubmit, submitting = false, submitLabel = 'Simpan transaksi', onCancel }) {
  const [form, setForm] = useState({ title: '', kind: 'expense', walletId: wallets[0]?.id || '', categoryId: '', date: today(), note: '', ...initialValue, amount: initialValue?.amount?.toString() || '' })
  const [error, setError] = useState('')
  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  const submit = (event) => {
    event.preventDefault()
    const amount = parseMoney(form.amount)
    if (!form.title.trim() || !amount || !form.walletId || !form.date) { setError('Lengkapi nama, nominal, dompet, dan tanggal terlebih dahulu.'); return }
    setError('')
    onSubmit({ ...form, title: form.title.trim(), amount, categoryId: form.categoryId || null, note: form.note.trim() })
  }
  const relevantCategories = categories.filter((category) => category.kind === form.kind)
  return <form onSubmit={submit} className="space-y-4">
    <label><span className="field-label">Nama transaksi</span><input className="field" name="title" value={form.title} onChange={update} placeholder="Contoh: Makan siang" /></label>
    <label><span className="field-label">Nominal</span><input className="field text-2xl font-black" name="amount" inputMode="numeric" value={form.amount ? formatMoney(parseMoney(form.amount)) : ''} onChange={(event) => setForm((current) => ({ ...current, amount: String(parseMoney(event.target.value)) }))} placeholder="Rp0" /></label>
    <div className="grid grid-cols-2 gap-3"><label><span className="field-label">Tipe</span><select className="field" name="kind" value={form.kind} onChange={update}><option value="expense">Pengeluaran</option><option value="income">Pemasukan</option></select></label><label><span className="field-label">Dompet</span><select className="field" name="walletId" value={form.walletId} onChange={update}>{wallets.map((wallet) => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}</select></label></div>
    <div className="grid grid-cols-2 gap-3"><label><span className="field-label">Kategori</span><select className="field" name="categoryId" value={form.categoryId || ''} onChange={update}><option value="">Tanpa kategori</option>{relevantCategories.map((category) => <option key={category.id} value={category.id}>{category.emoji} {category.name}</option>)}</select></label><label><span className="field-label">Tanggal</span><input className="field" type="date" name="date" value={form.date} onChange={update} /></label></div>
    <label><span className="field-label">Catatan <span className="normal-case tracking-normal">(opsional)</span></span><textarea className="field min-h-20 resize-none" name="note" value={form.note} onChange={update} placeholder="Tambahkan keterangan" /></label>
    {error && <p role="alert" className="rounded-2xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>}
    <div className="flex gap-2 pt-2">{onCancel && <Button type="button" variant="secondary" className="flex-1" disabled={submitting} onClick={onCancel}>Batal</Button>}<Button className="flex-[2]" type="submit" disabled={submitting}>{submitting ? 'Menyimpan…' : submitLabel}</Button></div>
  </form>
}
