import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('índices del escáner', () => {
  it('daily_payments no tiene TTL: copiar el fieldOverride de SaloSuit caducaría cobros', () => {
    const indexes = JSON.parse(
      readFileSync('firestore.indexes.json', 'utf8'),
    ) as {
      fieldOverrides?: Array<{ collectionGroup?: string; ttl?: boolean }>
      indexes?: Array<{ collectionGroup?: string }>
    }
    const ttlCobros = (indexes.fieldOverrides ?? []).filter(
      (override) =>
        override.collectionGroup === 'daily_payments' && override.ttl === true,
    )
    expect(ttlCobros).toEqual([])
    expect(
      (indexes.indexes ?? []).some(
        (indice) => indice.collectionGroup === 'daily_payments',
      ),
    ).toBe(true)
  })
})
