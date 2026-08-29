import { useCallback, useEffect, useRef, useState } from 'react'
import { Archive, Pencil, Plus, Sparkles } from 'lucide-react'
import { PageHeader } from '../../components/ui/page-header'
import { Card } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { useFinanceStore } from '../../stores/finance-store'
import { apiClient, createIdempotencyKey } from '../../services/api/client'
import { formatMoney, parseMoney } from '../../domain/money'

const errorMessage = (error) => error?.detail || error?.message || 'Terjadi kendala. Coba lagi.'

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

function StatePanel({ title, text, action }) {
  return <section className="rounded-5xl border border-line bg-white p-7 text-center shadow-soft"><p className="text-lg font-black">{title}</p><p className="mt-2 text-sm text-muted">{text}</p>{action}</section>
}

export function AssetsPage() {
  const wallets = useFinanceStore((state) => state.wallets)
  const assets = useFinanceStore((state) => state.assets)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editingAsset, setEditingAsset] = useState(null)
  const [pending, setPending] = useState(false)
  const [archiveArmed, setArchiveArmed] = useState(false)
  const createKey = useRef(null)

  const refreshResources = useCallback(async () => {
    setStatus('loading')
    setError('')
    try {
      const [nextAssets, nextWallets] = await Promise.all([apiClient.listAssets(), apiClient.listWallets()])
      cacheResources({ assets: nextAssets, wallets: nextWallets })
      setStatus('ready')
      return nextAssets
    } catch (requestError) {
      setError(errorMessage(requestError))
      setStatus('error')
      throw requestError
    }
  }, [])

  useEffect(() => {
    refreshResources().catch(() => undefined)
  }, [refreshResources])

  const saveAsset = async (input) => {
    setPending(true)
    setError('')
    try {
      if (editingAsset) await apiClient.updateAsset(editingAsset.id, { ...input, revision: editingAsset.revision })
      else {
        const fingerprint = JSON.stringify(input)
        if (createKey.current?.fingerprint !== fingerprint) createKey.current = { fingerprint, key: createIdempotencyKey() }
        await apiClient.createAsset(input, { idempotencyKey: createKey.current.key })
        createKey.current = null
      }
      await refreshResources()
      setShowCreate(false)
      setEditingAsset(null)
      setArchiveArmed(false)
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setPending(false)
    }
  }

  const archiveAsset = async () => {
    if (!editingAsset) return
    setPending(true)
    setError('')
    try {
      await apiClient.deleteAsset(editingAsset.id, editingAsset.revision)
      await refreshResources()
      setEditingAsset(null)
      setArchiveArmed(false)
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setPending(false)
    }
  }

  const total = wallets.reduce((sum, wallet) => sum + wallet.currentBalance, 0) + assets.reduce((sum, asset) => sum + (asset.kind === 'liability' ? -asset.value : asset.value), 0)
  const liquid = assets.filter((item) => item.kind === 'liquid')
  const fixed = assets.filter((item) => item.kind === 'fixed')
  const liabilities = assets.filter((item) => item.kind === 'liability')
  const initialLoad = status === 'loading' && wallets.length === 0 && assets.length === 0
  const loadFailed = status === 'error' && wallets.length === 0 && assets.length === 0

  return <div className="page-content safe-bottom">
    <PageHeader title="Aset" eyebrow="Kekayaan kamu" />
    <section className="mb-6 overflow-hidden rounded-5xl bg-ink p-6 text-white"><div className="mb-9 flex items-start justify-between"><span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold">Estimasi kekayaan bersih</span><Sparkles className="text-lime" /></div><p className={`text-4xl font-black tracking-tight ${total < 0 ? 'text-pink-300' : ''}`}>{total < 0 ? `-${formatMoney(Math.abs(total))}` : formatMoney(total)}</p><p className="mt-3 text-xs leading-relaxed text-white/55">Termasuk saldo dompet, aset tercatat, dan kewajiban.</p></section>
    {initialLoad && <StatePanel title="Memuat aset…" text="Kami sedang mengambil aset dan dompet terbaru dari akunmu." />}
    {loadFailed && <StatePanel title="Aset belum dapat dimuat" text={error} action={<Button className="mt-5" type="button" onClick={() => refreshResources().catch(() => undefined)}>Coba lagi</Button>} />}
    {!initialLoad && !loadFailed && wallets.length === 0 && assets.length === 0 && <StatePanel title="Belum ada aset" text="Tambahkan aset atau dompet untuk melihat kekayaan bersihmu." />}
    {(wallets.length > 0 || assets.length > 0) && <><AssetGroup title="Dompet & saldo" emptyText="Belum ada dompet aktif." items={wallets.map((wallet) => ({ id: wallet.id, emoji: wallet.emoji, name: wallet.name, value: wallet.currentBalance, detail: 'Saldo dompet' }))} /><AssetGroup title="Aset likuid" emptyText="Belum ada aset likuid." items={liquid} onEdit={setEditingAsset} /><AssetGroup title="Aset tetap" emptyText="Belum ada aset tetap." items={fixed} onEdit={setEditingAsset} /><AssetGroup title="Kewajiban" emptyText="Belum ada kewajiban tercatat." items={liabilities} onEdit={setEditingAsset} liability /></>}
    {error && !loadFailed && <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>}
    {(showCreate || editingAsset) ? <section className="mt-5 rounded-5xl border border-line bg-white p-5 shadow-soft"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-black">{editingAsset ? 'Ubah aset' : 'Aset baru'}</h2><Button type="button" variant="ghost" onClick={() => { setShowCreate(false); setEditingAsset(null); setArchiveArmed(false) }}>Tutup</Button></div><AssetForm key={editingAsset?.id || 'new-asset'} initialAsset={editingAsset} pending={pending} onCancel={() => { setShowCreate(false); setEditingAsset(null); setArchiveArmed(false) }} onSubmit={saveAsset} />{editingAsset && (archiveArmed ? <div className="mt-4 rounded-2xl bg-red-50 p-3"><p className="text-xs font-medium text-red-700">Arsipkan aset ini? Aset tidak akan muncul di daftar aktif.</p><div className="mt-3 flex gap-2"><Button type="button" variant="secondary" className="flex-1" onClick={() => setArchiveArmed(false)}>Batal</Button><Button type="button" className="flex-1 bg-red-600 text-white hover:bg-red-700" disabled={pending} onClick={archiveAsset}>Arsipkan sekarang</Button></div></div> : <button type="button" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-red-700" onClick={() => setArchiveArmed(true)}><Archive size={16} /> Arsipkan aset</button>)}</section> : <button type="button" onClick={() => setShowCreate(true)} className="mt-5 flex w-full items-center justify-center gap-2 rounded-3xl border border-dashed border-neutral-300 py-4 text-sm font-bold text-muted"><Plus size={18} /> Tambah aset</button>}
  </div>
}

function AssetGroup({ title, items, emptyText, onEdit, liability = false }) {
  return <section className="mb-6"><h2 className="mb-3 text-lg font-black">{title}</h2><Card className="divide-y divide-line px-4">{items.length ? items.map((item) => <div key={item.id} className="flex items-center gap-3 py-4"><span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-panel text-xl">{item.emoji}</span><span className="min-w-0 flex-1"><b className="block truncate text-sm">{item.name}</b><small className="text-xs text-muted">{item.detail || (liability ? 'Mengurangi kekayaan bersih' : 'Tercatat di Saku')}</small></span><span className="flex items-center gap-2"><b className={`text-sm ${liability ? 'text-red-700' : ''}`}>{liability ? `-${formatMoney(item.value)}` : formatMoney(item.value)}</b>{onEdit && <button type="button" className="icon-button h-9 w-9 border border-line" aria-label={`Ubah ${item.name}`} onClick={() => onEdit(item)}><Pencil size={15} /></button>}</span></div>) : <p className="py-7 text-center text-sm text-muted">{emptyText}</p>}</Card></section>
}

function AssetForm({ initialAsset, onSubmit, onCancel, pending }) {
  const [form, setForm] = useState({ name: initialAsset?.name || '', emoji: initialAsset?.emoji || '💎', value: initialAsset?.value?.toString() || '', kind: initialAsset?.kind || 'liquid' })
  const [validationError, setValidationError] = useState('')
  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  const submit = (event) => {
    event.preventDefault()
    const value = parseMoney(form.value)
    if (!form.name.trim() || !form.emoji.trim()) { setValidationError('Lengkapi nama dan emoji aset terlebih dahulu.'); return }
    setValidationError('')
    onSubmit({ name: form.name.trim(), emoji: form.emoji.trim(), value, kind: form.kind })
  }

  return <form onSubmit={submit} className="space-y-4"><div className="grid grid-cols-[1fr_5rem] gap-3"><label><span className="field-label">Nama aset</span><input className="field" name="name" value={form.name} onChange={update} placeholder="Contoh: Emas" /></label><label><span className="field-label">Emoji</span><input className="field text-center text-xl" name="emoji" value={form.emoji} onChange={update} /></label></div><label><span className="field-label">Nilai</span><input className="field text-lg font-black" name="value" inputMode="numeric" value={form.value ? formatMoney(parseMoney(form.value)) : ''} onChange={(event) => setForm((current) => ({ ...current, value: String(parseMoney(event.target.value)) }))} placeholder="Rp0" /></label><label><span className="field-label">Jenis</span><select className="field" name="kind" value={form.kind} onChange={update}><option value="liquid">Aset likuid</option><option value="fixed">Aset tetap</option><option value="liability">Kewajiban</option></select></label>{form.kind === 'liability' && <p className="rounded-2xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">Nilai kewajiban akan mengurangi kekayaan bersih.</p>}{validationError && <p role="alert" className="rounded-2xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{validationError}</p>}<div className="flex gap-2 pt-2"><Button type="button" variant="secondary" className="flex-1" onClick={onCancel}>Batal</Button><Button type="submit" className="flex-[2]" disabled={pending}>{pending ? 'Menyimpan…' : 'Simpan aset'}</Button></div></form>
}
