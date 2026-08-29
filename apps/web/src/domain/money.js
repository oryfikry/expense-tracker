export const formatMoney = (amount, options = {}) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0, ...options }).format(amount)
export const formatCompactMoney = (amount) => amount >= 1000000 ? `Rp${(amount / 1000000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt` : formatMoney(amount)
export const parseMoney = (value) => Number(String(value).replace(/[^0-9]/g, '')) || 0
