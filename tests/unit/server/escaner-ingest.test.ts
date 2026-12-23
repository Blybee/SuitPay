import { describe, expect, it } from 'vitest'
import { responderIngestYape } from '../../../src/server/escaner/yape-ingest.ts'

describe('webhook /api/yape/ingest', () => {
  it('OPTIONS responde 204 y un POST sin Bearer no llega a Firestore', async () => {
    const options = await responderIngestYape(
      new Request('http://local/api/yape/ingest', { method: 'OPTIONS' }),
    )
    expect(options.status).toBe(204)

    const sinToken = await responderIngestYape(
      new Request('http://local/api/yape/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'heartbeat',
          deviceId: 'caja-yape-1',
        }),
      }),
    )
    expect(sinToken.status).toBe(401)
    expect(await sinToken.json()).toEqual({ ok: false, error: 'unauthorized' }) // pragma: allowlist secret
  })

  it('un deviceId inválido se rechaza antes de autenticar', async () => {
    const respuesta = await responderIngestYape(
      new Request('http://local/api/yape/ingest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${'a'.repeat(64)}`,
        },
        body: JSON.stringify({ type: 'heartbeat', deviceId: '../otro' }),
      }),
    )
    expect(respuesta.status).toBe(400)
    expect(await respuesta.json()).toEqual({
      ok: false, // pragma: allowlist secret
      error: 'invalid-device',
    })
  })
})
