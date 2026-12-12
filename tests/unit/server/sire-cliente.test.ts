import { describe, expect, it } from 'vitest'
import {
  ClienteSire,
  urlExportarRce,
  urlExportarRvie,
  urlToken,
} from '#/server/sire/cliente.ts'
import type { CredencialesConRuc } from '#/server/sire/cliente.ts'

const CREDENCIALES: CredencialesConRuc = {
  ruc: '20535643998',
  usuarioSol: 'USUARIO',
  claveSol: 'clave-sol',
  clientId: 'client-id-1234',
  clientSecret: 'client-secret-1234',
}

function json(status: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function cliente(
  fetch: typeof globalThis.fetch,
  dormir?: (ms: number) => Promise<void>,
) {
  return new ClienteSire({
    credenciales: async () => CREDENCIALES,
    fetch,
    dormir: dormir ?? (async () => {}),
    consultasDeTicket: 1,
  })
}

describe('cliente SIRE', () => {
  it('arma el token y las descargas con las rutas del manual', () => {
    expect(urlToken('abc')).toBe(
      'https://api-seguridad.sunat.gob.pe/v1/clientessol/abc/oauth2/token/',
    )
    expect(urlExportarRvie('202603')).toContain(
      '/rvie/propuesta/web/propuesta/202603/exportapropuesta?codTipoArchivo=0',
    )
    expect(urlExportarRce('202603')).toContain('codOrigenEnvio=2')
    expect(urlExportarRce('202603')).not.toContain('numSerieCDP')
  })

  it('no pide otro token porque el cuerpo diga expires_in 1', async () => {
    const urls: string[] = []
    const cuerpos: string[] = []
    const fetchImpl: typeof fetch = async (entrada, init) => {
      const url = String(entrada)
      urls.push(url)
      if (url.includes('oauth2/token')) {
        cuerpos.push(String(init?.body ?? ''))
        return json(200, { access_token: 'token-1', expires_in: 1 })
      }
      return json(200, {
        registros: [
          { numTicket: 'T1', detalleTicket: { codEstadoEnvio: '01' } },
        ],
      })
    }
    const api = cliente(fetchImpl)
    await api.consultar('rvie', '202603', 'T1')
    await api.consultar('rvie', '202603', 'T1')
    expect(urls.filter((url) => url.includes('oauth2/token'))).toHaveLength(1)
    expect(urls.filter((url) => !url.includes('oauth2/token'))).toHaveLength(2)
    expect(cuerpos[0]).toContain('username=20535643998USUARIO')
    expect(cuerpos[0]).toContain('scope=https%3A%2F%2Fapi-sire.sunat.gob.pe')
  })

  it('renueva el token una vez y se detiene si el segundo intento también es 401', async () => {
    let oauth = 0
    let api = 0
    const fetchImpl: typeof fetch = async (entrada) => {
      const url = String(entrada)
      if (url.includes('oauth2/token')) {
        oauth += 1
        return json(200, { access_token: `token-${oauth}`, expires_in: 3600 })
      }
      api += 1
      return new Response('no', { status: 401 })
    }
    await expect(
      cliente(fetchImpl).consultar('rvie', '202603', 'T1'),
    ).rejects.toThrow(
      'Las credenciales SOL no son válidas o fueron revocadas. Reemplázalas en Credenciales SOL.',
    )
    expect(oauth).toBe(2)
    expect(api).toBe(2)
  })

  it('espera 400 y 800 ms ante 503 y no espera ante 401', async () => {
    const sleeps: number[] = []
    let api = 0
    const fetchImpl: typeof fetch = async (entrada) => {
      const url = String(entrada)
      if (url.includes('oauth2/token')) return json(200, { access_token: 't' })
      api += 1
      if (api < 3) return new Response('ocupado', { status: 503 })
      return json(200, {
        registros: [
          { numTicket: 'T1', detalleTicket: { codEstadoEnvio: '01' } },
        ],
      })
    }
    await cliente(fetchImpl, async (ms) => {
      sleeps.push(ms)
    }).consultar('rvie', '202603', 'T1')
    expect(sleeps).toEqual([400, 800])

    const sleepsDe401: number[] = []
    const fetch401: typeof fetch = async (entrada) => {
      if (String(entrada).includes('oauth2/token')) {
        return json(200, { access_token: 't' })
      }
      return new Response('no', { status: 401 })
    }
    await expect(
      cliente(fetch401, async (ms) => {
        sleepsDe401.push(ms)
      }).consultar('rvie', '202603', 'T9'),
    ).rejects.toThrow(
      'Las credenciales SOL no son válidas o fueron revocadas. Reemplázalas en Credenciales SOL.',
    )
    expect(sleepsDe401).toEqual([])
  })

  it('si SUNAT no responde, dice que se puede volver a pedir', async () => {
    const fetchCaido: typeof fetch = async () => {
      throw new Error('red')
    }
    await expect(cliente(fetchCaido).descargarRvie('202603')).rejects.toThrow(
      'SUNAT no respondió la propuesta. Se puede volver a pedir más tarde.',
    )
  })
})
