export const MAX_SAFE_RUPIAH = Number.MAX_SAFE_INTEGER

export const isWholeRupiah = (value: unknown): value is number => Number.isSafeInteger(value) && value >= 0
