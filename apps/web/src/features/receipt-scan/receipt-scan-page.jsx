import { useRef, useState } from 'react'
import { Camera, ImageUp, LoaderCircle, ScanLine } from 'lucide-react'
import { PageHeader } from '../../components/ui/page-header'
import { Card } from '../../components/ui/card'
import { Button } from '../../components/ui/button'
import { TransactionForm } from '../../components/finance/transaction-form'
import { useFinanceStore } from '../../stores/finance-store'
import { extractMockReceipt } from '../../services/mock-receipt-service'

export function ReceiptScanPage() {
  const inputRef = useRef(null)
  const store = useFinanceStore()
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [drafts, setDrafts] = useState([])
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState('')
  const choose = () => inputRef.current?.click()
  const onFile = async (event) => {
    const selected = event.target.files?.[0]
    if (!selected) return
    if (!selected.type.startsWith('image/') || selected.size > 8 * 1024 * 1024) { setError('Gunakan gambar hingga 8 MB dalam format JPG, PNG, atau WebP.'); return }
    setError(''); setFile(selected); setPreview(URL.createObjectURL(selected)); setProcessing(true)
    try { setDrafts(await extractMockReceipt(selected)) } catch { setError('Struk belum dapat diproses. Coba gambar lain.') } finally { setProcessing(false) }
  }
  const save = (draft) => { const result = store.addTransaction(draft); if (result.success) setDrafts((items) => items.map((item) => item.id === draft.id ? { ...item, status: 'confirmed' } : item)) }
  return <div className="page-content safe-bottom"><PageHeader title="Scan struk" eyebrow="Buat transaksi otomatis" back />
    {!file && <Card className="overflow-hidden p-6 text-center"><div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-4xl bg-lime"><ScanLine size={34} /></div><h2 className="text-2xl font-black">Punya struk belanja?</h2><p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-muted">Foto atau unggah struk, lalu periksa catatan transaksi yang kami buat.</p><div className="mt-7 grid grid-cols-2 gap-3"><Button onClick={choose} variant="dark"><Camera size={18} /> Ambil foto</Button><Button onClick={choose} variant="secondary"><ImageUp size={18} /> Unggah gambar</Button></div><p className="mt-5 text-xs text-muted">Simulasi lokal · gambar tetap di perangkat ini</p></Card>}
    <input ref={inputRef} onChange={onFile} className="hidden" type="file" accept="image/png,image/jpeg,image/webp" capture="environment" />
    {error && <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
    {file && <><Card className="mb-5 overflow-hidden"><img src={preview} alt={`Pratinjau ${file.name}`} className="h-48 w-full object-cover" /><div className="flex items-center justify-between p-4"><span><b className="block text-sm">{file.name}</b><small className="text-xs text-muted">{Math.ceil(file.size / 1024)} KB</small></span><Button variant="secondary" onClick={choose}>Ganti</Button></div></Card>{processing && <Card className="mb-5 flex items-center gap-3 p-5"><LoaderCircle className="animate-spin text-limeDark" /><span><b className="block text-sm">Membaca struk…</b><small className="text-muted">Ini adalah simulasi pemindaian lokal.</small></span></Card>}{drafts.map((draft) => draft.status === 'confirmed' ? <Card key={draft.id} className="mb-5 p-5 text-center"><b>✓ Transaksi ditambahkan</b></Card> : <Card key={draft.id} className="mb-5 p-5"><div className="mb-4 flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-lime font-black">✓</span><b>Periksa transaksi</b></div><TransactionForm initialValue={draft} wallets={store.wallets} categories={store.categories} onSubmit={save} submitLabel="Tambahkan transaksi" /></Card>)}</>}
  </div>
}
