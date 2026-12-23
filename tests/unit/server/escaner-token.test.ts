import { describe, expect, it } from 'vitest'
import {
  hashDeviceToken,
  notificationDedupeId,
  tokenMatches,
} from '../../../src/server/escaner/token-dispositivo.ts'

const TOKEN = 'a'.repeat(64)

describe('token del listener Yape', () => {
  it('acepta el token que produjo el hash y rechaza otro de 64 hex', () => {
    const hash = hashDeviceToken(TOKEN)
    expect(hash).toHaveLength(64)
    expect(tokenMatches(TOKEN, hash)).toBe(true)
    expect(tokenMatches('b'.repeat(64), hash)).toBe(false) // pragma: allowlist secret
    expect(tokenMatches(TOKEN, 'no-es-un-hash')).toBe(false) // pragma: allowlist secret
  })

  it('la misma key+postTime produce el mismo id; otra key no', () => {
    const base = {
      deviceId: 'caja-yape-1',
      postTime: 100,
      title: 'Yape',
      text: 'Ana te yapeó',
      bigText: '',
    }
    expect(notificationDedupeId({ ...base, key: 'k1' })).toBe(
      notificationDedupeId({ ...base, key: 'k1' }),
    )
    expect(notificationDedupeId({ ...base, key: 'k1' })).not.toBe(
      notificationDedupeId({ ...base, key: 'k2' }),
    )
  })
})
