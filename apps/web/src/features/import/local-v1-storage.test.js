import { describe, expect, test } from 'bun:test'
import { inspectLocalV1Storage } from './local-v1-storage'

const payload = {
  version: 1,
  wallets: [{ id: 'wallet-1', name: 'Cash', emoji: '💵', color: '#FFFFFF', openingBalance: 0, type: 'cash' }],
  categories: [],
  transactions: [],
  goals: [],
  assets: [],
}

describe('inspectLocalV1Storage', () => {
  test('accepts a Zustand persisted envelope and returns entity counts', () => {
    expect(inspectLocalV1Storage(JSON.stringify({ state: payload, version: 3 }))).toMatchObject({
      status: 'ready',
      payload,
      counts: { wallets: 1, categories: 0, transactions: 0, goals: 0, assets: 0 },
    })
  })

  test('rejects malformed legacy state without returning a partial payload', () => {
    const result = inspectLocalV1Storage(JSON.stringify({ ...payload, transactions: [{ id: 'transaction-1' }] }))

    expect(result.status).toBe('invalid')
    expect(result).not.toHaveProperty('payload')
  })
})
