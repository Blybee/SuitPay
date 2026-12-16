import { describe, expect, it } from 'vitest'
import { ErrorDeSuitPay } from '#/server/errores.ts'
import {
  ClienteSire,
  urlExportarRce,
  urlExportarRvie,
  urlToken,
} from '#/server/sire/cliente.ts'
import type { CredencialesConRuc } from '#/server/sire/cliente.ts'

const CREDENCIALES: CredencialesConRuc = {
  ruc: '20111111111',
  usuarioSol: 'USUARIO',
  claveSol: 'clave-sol',
  clientId: 'client-id-1234',
  clientSecret: 'client-secret-1234',
}

const CUERPO_TOKEN =
  'grant_type=password&scope=https%3A%2F%2Fapi-sire.sunat.gob.pe&client_id=client-id-1234&client_secret=client-secret-1234&username=20111111111USUARIO&password=clave-sol'

const URL_PERIODOS =
  'https://api-sire.sunat.gob.pe/v1/contribuyente/migeigv/libros/rvierce/padron/web/omisos/140000/periodos'

const MENSAJE_ALCANCE = 'La aplicación en SUNAT SOL debe tener alcance Desktop.'

function json(status: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function ticketPendiente(): Response {
  return json(200, {
    registros: [{ numTicket: 'T1', detalleTicket: { codEstadoEnvio: '01' } }],
  })
}

function cliente(
  fetch: typeof globalThis.fetch,
  opciones?: {
    dormir?: (ms: number) => Promise<void>
    ahora?: () => number
  },
) {
  return new ClienteSire({
    credenciales: async () => CREDENCIALES,
    fetch,
    dormir: opciones?.dormir ?? (async () => {}),
    ahora: opciones?.ahora,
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

  it('pide el token con grant_type, scope y el usuario concatenado al RUC', async () => {
    let cuerpo = ''
    let tipo = ''
    const fetchImpl: typeof fetch = async (entrada, init) => {
      const url = String(entrada)
      if (url.includes('oauth2/token')) {
        cuerpo = String(init?.body ?? '')
        tipo = new Headers(init?.headers).get('Content-Type') ?? ''
        return json(200, { access_token: 'token-1', expires_in: 3600 })
      }
      return ticketPendiente()
    }
    await cliente(fetchImpl).consultar('rvie', '202603', 'T1')
    expect(cuerpo).toBe(CUERPO_TOKEN)
    expect(tipo).toBe('application/x-www-form-urlencoded')
  })

  it('reusa el token mientras falte más de un minuto para expires_in', async () => {
    let ahora = 1_700_000_000_000
    let oauth = 0
    const fetchImpl: typeof fetch = async (entrada) => {
      if (String(entrada).includes('oauth2/token')) {
        oauth += 1
        return json(200, { access_token: `token-${oauth}`, expires_in: 3600 })
      }
      return ticketPendiente()
    }
    const api = cliente(fetchImpl, { ahora: () => ahora })
    await api.consultar('rvie', '202603', 'T1')
    ahora += 3_539_000
    await api.consultar('rvie', '202603', 'T1')
    expect(oauth).toBe(1)
  })

  it('pide otro token al cruzar el minuto previo a expires_in', async () => {
    let ahora = 1_700_000_000_000
    let oauth = 0
    const fetchImpl: typeof fetch = async (entrada) => {
      if (String(entrada).includes('oauth2/token')) {
        oauth += 1
        return json(200, { access_token: `token-${oauth}`, expires_in: 3600 })
      }
      return ticketPendiente()
    }
    const api = cliente(fetchImpl, { ahora: () => ahora })
    await api.consultar('rvie', '202603', 'T1')
    ahora += 3_540_000
    await api.consultar('rvie', '202603', 'T1')
    expect(oauth).toBe(2)
  })

  it('pide otro token cuando expires_in de un segundo ya venció', async () => {
    let ahora = 0
    let oauth = 0
    const fetchImpl: typeof fetch = async (entrada) => {
      if (String(entrada).includes('oauth2/token')) {
        oauth += 1
        return json(200, { access_token: `token-${oauth}`, expires_in: 1 })
      }
      return ticketPendiente()
    }
    const api = cliente(fetchImpl, { ahora: () => ahora })
    await api.consultar('rvie', '202603', 'T1')
    ahora = 1_000
    await api.consultar('rvie', '202603', 'T1')
    expect(oauth).toBe(2)
  })

  it('un 401 con token recién emitido dice alcance Desktop y no pide otro', async () => {
    let oauth = 0
    let api = 0
    const fetchImpl: typeof fetch = async (entrada) => {
      if (String(entrada).includes('oauth2/token')) {
        oauth += 1
        return json(200, { access_token: `token-${oauth}`, expires_in: 3600 })
      }
      api += 1
      return new Response('<html>cuerpo-que-no-sale</html>', {
        status: 401,
        headers: { 'Content-Type': 'text/html' },
      })
    }
    const error = await cliente(fetchImpl)
      .consultar('rvie', '202603', 'T1')
      .then(
        () => null,
        (atrapado: unknown) => atrapado,
      )
    expect(error).toBeInstanceOf(ErrorDeSuitPay)
    const suit = error as ErrorDeSuitPay
    expect(suit.codigo).toBe('sire_alcance_desktop')
    expect(suit.mensajeParaVendedor).toBe(MENSAJE_ALCANCE)
    expect(suit.message).not.toContain('cuerpo-que-no-sale')
    expect(suit.message).not.toContain('token-1')
    expect(oauth).toBe(1)
    expect(api).toBe(1)
  })

  it('un 401 del propio token es credencial inválida, no alcance Desktop', async () => {
    let api = 0
    const fetchImpl: typeof fetch = async () => {
      api += 1
      return new Response('no', { status: 401 })
    }
    const error = await cliente(fetchImpl)
      .probarConexion()
      .then(
        () => null,
        (atrapado: unknown) => atrapado,
      )
    expect(error).toBeInstanceOf(ErrorDeSuitPay)
    expect((error as ErrorDeSuitPay).codigo).toBe('credenciales_sire_invalidas')
    expect(api).toBe(1)
  })

  it('un 401 de un token ya cacheado renueva una sola vez', async () => {
    let oauth = 0
    let api = 0
    const fetchImpl: typeof fetch = async (entrada) => {
      if (String(entrada).includes('oauth2/token')) {
        oauth += 1
        return json(200, { access_token: `token-${oauth}`, expires_in: 3600 })
      }
      api += 1
      if (api === 2) return new Response('no', { status: 401 })
      return ticketPendiente()
    }
    const apiCliente = cliente(fetchImpl)
    await apiCliente.consultar('rvie', '202603', 'T1')
    await apiCliente.consultar('rvie', '202603', 'T1')
    expect(oauth).toBe(2)
    expect(api).toBe(3)
  })

  it('si el token renovado también recibe 401, se detiene en alcance Desktop', async () => {
    let oauth = 0
    let api = 0
    const fetchImpl: typeof fetch = async (entrada) => {
      if (String(entrada).includes('oauth2/token')) {
        oauth += 1
        return json(200, { access_token: `token-${oauth}`, expires_in: 3600 })
      }
      api += 1
      if (api === 1) return ticketPendiente()
      return new Response('no', { status: 401 })
    }
    const apiCliente = cliente(fetchImpl)
    await apiCliente.consultar('rvie', '202603', 'T1')
    await expect(apiCliente.consultar('rvie', '202603', 'T1')).rejects.toThrow(
      MENSAJE_ALCANCE,
    )
    expect(oauth).toBe(2)
    expect(api).toBe(3)
  })

  it('probar conexión consulta los periodos RVIE y no devuelve el cuerpo', async () => {
    const urls: string[] = []
    const autorizaciones: string[] = []
    const fetchImpl: typeof fetch = async (entrada, init) => {
      const url = String(entrada)
      urls.push(url)
      if (url.includes('oauth2/token')) {
        return json(200, { access_token: 'token-1', expires_in: 3600 })
      }
      autorizaciones.push(new Headers(init?.headers).get('Authorization') ?? '')
      return json(200, { periodos: ['202511'], access_token: 'no-devolver' })
    }
    const resultado = await cliente(fetchImpl).probarConexion()
    expect(resultado).toBeUndefined()
    expect(urls[1]).toBe(URL_PERIODOS)
    expect(autorizaciones).toEqual(['Bearer token-1'])
  })

  it('espera 400 y 800 ms ante 503 y no espera ante 401', async () => {
    const sleeps: number[] = []
    let api = 0
    const fetchImpl: typeof fetch = async (entrada) => {
      const url = String(entrada)
      if (url.includes('oauth2/token')) {
        return json(200, { access_token: 't', expires_in: 3600 })
      }
      api += 1
      if (api < 3) return new Response('ocupado', { status: 503 })
      return ticketPendiente()
    }
    await cliente(fetchImpl, {
      dormir: async (ms) => {
        sleeps.push(ms)
      },
    }).consultar('rvie', '202603', 'T1')
    expect(sleeps).toEqual([400, 800])

    const sleepsDe401: number[] = []
    const fetch401: typeof fetch = async (entrada) => {
      if (String(entrada).includes('oauth2/token')) {
        return json(200, { access_token: 't', expires_in: 3600 })
      }
      return new Response('no', { status: 401 })
    }
    await expect(
      cliente(fetch401, {
        dormir: async (ms) => {
          sleepsDe401.push(ms)
        },
      }).consultar('rvie', '202603', 'T9'),
    ).rejects.toThrow(MENSAJE_ALCANCE)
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
