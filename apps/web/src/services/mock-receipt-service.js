import { today } from '../domain/dates'

export const extractMockReceipt = async (file) => {
  await new Promise((resolve) => setTimeout(resolve, 800))
  return [{ id: `receipt-${Date.now()}`, title: file.name.replace(/\.[^.]+$/, '') || 'Belanja dari struk', amount: 75000, kind: 'expense', walletId: 'bca', categoryId: 'shopping', date: today(), note: 'Dibuat dari simulasi scan struk', source: 'receipt', status: 'pending' }]
}
