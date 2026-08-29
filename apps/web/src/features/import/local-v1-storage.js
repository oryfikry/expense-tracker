import { localV1ImportSchema } from '@budgdt/shared/contracts'

export const LOCAL_V1_STORAGE_KEY = 'saku-finance-v1'

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

const formatIssues = (issues) => issues.slice(0, 3).map((issue) => {
  const path = issue.path.length ? issue.path.join('.') : 'Data'
  return `${path}: ${issue.message}`
})

export function inspectLocalV1Storage(raw) {
  if (raw === null) return { status: 'missing' }

  try {
    const decoded = JSON.parse(raw)
    const payload = isRecord(decoded) && 'state' in decoded ? decoded.state : decoded
    const parsed = localV1ImportSchema.safeParse(payload)

    if (!parsed.success) {
      return { status: 'invalid', raw, issues: formatIssues(parsed.error.issues) }
    }

    return {
      status: 'ready',
      raw,
      payload: parsed.data,
      counts: {
        wallets: parsed.data.wallets.length,
        categories: parsed.data.categories.length,
        transactions: parsed.data.transactions.length,
        goals: parsed.data.goals.length,
        assets: parsed.data.assets.length,
      },
    }
  } catch {
    return { status: 'invalid', raw, issues: ['Data browser tidak dapat dibaca sebagai JSON yang valid.'] }
  }
}

export function readLocalV1Storage() {
  try {
    return inspectLocalV1Storage(localStorage.getItem(LOCAL_V1_STORAGE_KEY))
  } catch {
    return { status: 'unavailable', issues: ['Penyimpanan browser tidak tersedia pada perangkat ini.'] }
  }
}
