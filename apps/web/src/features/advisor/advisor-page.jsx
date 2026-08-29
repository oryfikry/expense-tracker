import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronDown, Coins, History, Send, Sparkles, UserRound } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/button'
import { useAdvisorStore } from '../../stores/advisor-store'
import { useFinanceStore } from '../../stores/finance-store'
import { parseAdvisorPrompt } from '../../services/local-advisor-service'
import { formatMoney, parseMoney } from '../../domain/money'

export function AdvisorPage() {
  const navigate = useNavigate()
  const finance = useFinanceStore()
  const { credits, messages, drafts, submit, updateDraft, setDraftStatus } = useAdvisorStore()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const endRef = useRef(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, drafts.length])

  const send = (event) => {
    event.preventDefault()
    if (!text.trim()) return
    if (!credits) {
      setError('Kredit kamu habis. Coba lagi setelah saldo kredit ditambah.')
      return
    }
    if (submit(text.trim(), parseAdvisorPrompt(text))) {
      setText('')
      setError('')
    }
  }

  const confirm = (draft) => {
    const result = finance.addTransaction({ ...draft, id: undefined })
    if (result.success) setDraftStatus(draft.id, 'confirmed')
  }

  return <div className="min-h-dvh bg-canvas pb-[calc(10.25rem+env(safe-area-inset-bottom))]">
    <header className="sticky top-0 z-20 flex items-center gap-1 border-b border-line bg-canvas/95 px-5 py-4 backdrop-blur">
      <button className="icon-button -ml-2" onClick={() => navigate(-1)} aria-label="Kembali"><ArrowLeft size={26} /></button>
      <button className="icon-button" aria-label="Riwayat Advisor"><History size={23} /></button>
      <Sparkles className="ml-2 fill-lime text-lime" size={29} />
      <h1 className="ml-1 flex-1 text-[1.7rem] font-black tracking-tight">AI Advisor</h1>
      <span className="flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-2 text-sm font-black"><Coins size={17} className="text-[#d99a19]" />{credits}</span>
    </header>

    <main className="px-5 pt-7">
      <div className="space-y-6">
        {messages.length === 0 && <section className="rounded-4xl bg-panel p-5">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted">Advisor lokal</p>
          <h2 className="text-xl font-black">Catat transaksi cukup pakai bahasa sehari-hari.</h2>
          <p className="mt-2 text-sm leading-6 text-muted">Contoh: “Beli mie ayam 20rb dan es teh 5rb pakai BCA.”</p>
        </section>}

        {messages.map((message) => <article key={message.id} className={`flex gap-3 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
          {message.role === 'assistant' && <span className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-lime text-ink"><span className="text-xl">🤖</span></span>}
          <div className={message.role === 'user' ? 'max-w-[calc(100%-3.5rem)] rounded-[1.85rem] rounded-tr-md bg-ink px-5 py-4 text-[1.05rem] leading-8 text-white' : 'w-[calc(100%-3.5rem)] rounded-[1.85rem] rounded-tl-md bg-panel px-5 py-4 text-[1.05rem] leading-8 text-ink'}>
            <p>{message.content}</p>
            {message.role === 'assistant' && message.draftIds?.map((draftId) => {
              const draft = drafts.find((item) => item.id === draftId)
              if (!draft || draft.status === 'discarded') return null
              if (draft.status === 'confirmed') return <div key={draftId} className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800">✓ {draft.title} ditambahkan</div>
              return <DraftCard key={draftId} draft={draft} wallets={finance.wallets} categories={finance.categories} onChange={(value) => updateDraft(draftId, value)} onConfirm={() => confirm(draft)} onDiscard={() => setDraftStatus(draftId, 'discarded')} />
            })}
          </div>
          {message.role === 'user' && <span className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-neutral-200 text-neutral-500"><UserRound size={24} /></span>}
        </article>)}
      </div>
      <div ref={endRef} />
    </main>

    <form onSubmit={send} className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[560px] border-t border-line bg-canvas/95 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
      <div className="flex items-center gap-2 rounded-[1.7rem] bg-white p-2 shadow-soft">
        <input aria-label="Pesan untuk AI Advisor" value={text} onChange={(event) => setText(event.target.value)} className="min-w-0 flex-1 bg-transparent px-3 py-3 text-sm placeholder:text-neutral-400" placeholder="Tanya apa saja tentang keuangan" />
        <button className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lime transition active:scale-95 disabled:opacity-40" disabled={!text.trim() || !credits} aria-label="Kirim pesan"><Send size={21} /></button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs font-medium text-red-700">{error}</p>}
      <div className="flex items-center justify-between px-1 pt-3 text-[11px] text-muted"><span>ⓘ Saran AI hanya untuk tujuan informasi.</span><span>◉ 1 kredit/pesan</span></div>
    </form>
  </div>
}

function DraftCard({ draft, wallets, categories, onChange, onConfirm, onDiscard }) {
  const update = (key, value) => onChange({ [key]: value })
  const relevantCategories = categories.filter((category) => category.kind === draft.kind)
  return <section className="mt-5 overflow-hidden rounded-[1.75rem] border border-neutral-200 bg-white text-ink shadow-sm">
    <div className="flex items-center gap-2 border-b border-line px-4 py-3"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-lime"><Check size={18} strokeWidth={3} /></span><b className="text-sm">Tambah Transaksi?</b></div>
    <div className="p-4">
      <input aria-label="Catatan transaksi" className="w-full border-b border-dashed border-neutral-300 bg-transparent pb-2 text-sm font-semibold placeholder:text-neutral-500 focus:border-ink" value={draft.note} onChange={(event) => update('note', event.target.value)} placeholder="Tambah catatan…" />
      <input aria-label="Nominal transaksi" className="my-4 w-full bg-transparent text-3xl font-black tracking-tight focus:outline-none" inputMode="numeric" value={draft.amount ? formatMoney(draft.amount) : ''} onChange={(event) => update('amount', parseMoney(event.target.value))} placeholder="Rp0" />
      <div className="space-y-2 text-sm">
        <InlineField label="Tipe"><select value={draft.kind} onChange={(event) => update('kind', event.target.value)}><option value="expense">Pengeluaran</option><option value="income">Pemasukan</option></select></InlineField>
        <InlineField label="Wallet"><select value={draft.walletId} onChange={(event) => update('walletId', event.target.value)}>{wallets.map((wallet) => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}</select></InlineField>
        <InlineField label="Kategori"><select value={draft.categoryId || ''} onChange={(event) => update('categoryId', event.target.value || null)}><option value="">Tanpa Kategori</option>{relevantCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></InlineField>
        <InlineField label="Tanggal"><input type="date" value={draft.date} onChange={(event) => update('date', event.target.value)} /></InlineField>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2"><Button type="button" variant="secondary" className="text-xs" onClick={onDiscard}>Abaikan</Button><Button type="button" className="text-xs" onClick={onConfirm}>Tambah transaksi</Button></div>
    </div>
  </section>
}

function InlineField({ label, children }) {
  return <label className="grid grid-cols-[5.4rem_1fr] items-center gap-2"><span className="text-neutral-400">{label}</span><span className="relative rounded-xl border border-line bg-white px-3 py-2 font-medium [&_input]:w-full [&_input]:bg-transparent [&_select]:w-full [&_select]:appearance-none [&_select]:bg-transparent"><span className="block pr-5">{children}</span><ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" size={16} /></span></label>
}
