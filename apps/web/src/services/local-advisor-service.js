import { today } from '../domain/dates'

const walletAliases = { bca: 'bca', gopay: 'gopay', gojek: 'gopay', tunai: 'cash', cash: 'cash' }
const categoryKeywords = [
  { id: 'food', words: ['mie', 'ayam', 'teh', 'kopi', 'makan', 'nasi', 'bakso'] },
  { id: 'transport', words: ['bensin', 'pertalite', 'ojek', 'parkir'] },
  { id: 'shopping', words: ['belanja', 'baju', 'sepatu'] },
  { id: 'bills', words: ['internet', 'listrik', 'pulsa'] },
]

export const parseIndonesianMoney = (source) => {
  const match = source.toLowerCase().match(/(?:rp\s*)?(\d+(?:[.,]\d+)?)\s*(rb|ribu|k|jt|juta)?\b/)
  if (!match) return null

  const rawValue = match[1]
  const unit = match[2]
  const value = rawValue.includes('.') && !unit
    ? Number(rawValue.replaceAll('.', ''))
    : Number(rawValue.replace(',', '.'))

  return Math.round(value * (['rb', 'ribu', 'k'].includes(unit) ? 1000 : ['jt', 'juta'].includes(unit) ? 1000000 : 1))
}

export const parseAdvisorPrompt = (prompt) => {
  const lower = prompt.toLowerCase()
  const walletId = Object.entries(walletAliases).find(([alias]) => lower.includes(alias))?.[1] || 'bca'
  const chunks = lower.replace(/pakai\s+\w+/, '').split(/\s+(?:dan|,|&|lalu)\s+/).filter(Boolean)
  const drafts = chunks.map((chunk, index) => {
    const amount = parseIndonesianMoney(chunk)
    const title = chunk.replace(/(?:beli|bayar|untuk|sebesar|rp\s*\d[\d.,]*\s*(?:rb|ribu|k|jt|juta)?|\d[\d.,]*\s*(?:rb|ribu|k|jt|juta)?)/g, ' ').replace(/\s+/g, ' ').trim() || `Pengeluaran ${index + 1}`
    const category = categoryKeywords.find((item) => item.words.some((word) => title.includes(word)))
    return { id: `draft-${Date.now()}-${index}`, title: title.replace(/\bpakai\b.*$/, '').trim(), amount: amount || 0, kind: 'expense', walletId, categoryId: category?.id || null, date: today(), note: '', source: 'advisor', status: 'pending' }
  }).filter((draft) => draft.amount > 0)
  return drafts.length ? drafts : [{ id: `draft-${Date.now()}`, title: prompt, amount: 0, kind: 'expense', walletId, categoryId: null, date: today(), note: '', source: 'advisor', status: 'pending' }]
}
