import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import type { CryptoKey } from 'jose'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { crearApp } from '../../../src/mcp/app.ts'
import type { ConfiguracionDeAcceso } from '../../../src/mcp/acceso.ts'
import * as admin from '../../../src/server/firebase/admin.ts'

const UID_ADMIN = 'uid-admin-7f3c91'

const memoria = vi.hoisted(() => {
  const documentos = new Map<string, Record<string, unknown>>()

  function bd() {
    return {
      collection(nombre: string) {
        return {
          doc(id: string) {
            return { ruta: `${nombre}/${id}` }
          },
        }
      },
      async runTransaction<T>(
        operar: (tx: {
          get: (ref: { ruta: string }) => Promise<{
            exists: boolean
            data: () => Record<string, unknown> | undefined
          }>
          set: (
            ref: { ruta: string },
            datos: Record<string, unknown>,
            opciones?: { merge?: boolean },
          ) => void
          create: (
            ref: { ruta: string },
            datos: Record<string, unknown>,
          ) => void
        }) => Promise<T>,
      ): Promise<T> {
        const tx = {
          async get(ref: { ruta: string }) {
            const datos = documentos.get(ref.ruta)
            return {
              exists: datos !== undefined,
              data: () => (datos === undefined ? undefined : { ...datos }),
            }
          },
          set(
            ref: { ruta: string },
            datos: Record<string, unknown>,
            opciones?: { merge?: boolean },
          ) {
            const previo = documentos.get(ref.ruta)
            documentos.set(
              ref.ruta,
              opciones?.merge === true && previo !== undefined
                ? { ...previo, ...datos }
                : { ...datos },
            )
          },
          create(ref: { ruta: string }, datos: Record<string, unknown>) {
            if (documentos.has(ref.ruta))
              throw new Error(`ya existe ${ref.ruta}`)
            documentos.set(ref.ruta, { ...datos })
          },
        }
        return operar(tx)
      },
    }
  }

  return { documentos, bd }
})

vi.mock('../../../src/server/firebase/admin.ts', async (importOriginal) => {
  const original = await importOriginal<typeof admin>()
  return {
    ...original,
    bd: memoria.bd as unknown as typeof original.bd,
  }
})

describe('escritura MCP', () => {
  let cerrar: () => Promise<void>
  let jwksUrl: URL
  let emisor: string
  let recurso: URL
  let privada: CryptoKey

  beforeAll(async () => {
    const par = await generateKeyPair('RS256', { extractable: true })
    privada = par.privateKey
    const jwk = await exportJWK(par.publicKey)
    jwk.kid = 'prueba'
    jwk.alg = 'RS256'
    jwk.use = 'sig'
    const servidor = createServer((_req, res) => {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ keys: [jwk] }))
    })
    await new Promise<void>((resolve) => {
      servidor.listen(0, '127.0.0.1', () => resolve())
    })
    const puerto = (servidor.address() as AddressInfo).port
    jwksUrl = new URL(`http://127.0.0.1:${puerto}/jwks`)
    emisor = `http://127.0.0.1:${puerto}`
    recurso = new URL(`http://127.0.0.1:${puerto}/mcp`)
    cerrar = () =>
      new Promise((resolve, reject) => {
        servidor.close((error) => (error ? reject(error) : resolve()))
      })
  })

  afterAll(async () => {
    await cerrar()
  })

  it('un vendedor y un token sin alcance reciben 403', async () => {
    const vendedor = await firmar(privada, emisor, recurso.href, {
      firebase_uid: 'vend-1',
      scope: 'suitpay.escribir',
    })
    const sinAlcance = await firmar(privada, emisor, recurso.href, {
      firebase_uid: 'admin-1',
    })
    const acceso: ConfiguracionDeAcceso = {
      emisor,
      jwksUrl,
      recurso,
      claimUid: 'firebase_uid',
      cargarUsuario: async (uid) =>
        uid === 'admin-1'
          ? { estado: 'admitida', ficha: { uid, rol: 'administrador' } }
          : { estado: 'rechazada' },
    }
    const creado = crearApp({
      host: '127.0.0.1',
      hostsPermitidos: ['127.0.0.1'],
      origenesPermitidos: ['127.0.0.1'],
      acceso,
    })
    const cuerpo = {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'crear_cotizacion',
        arguments: {
          clave: 'cotizacion-1',
          lineas: [{ codigo: 'C1', cantidad: 1, precio: 1 }],
          cliente: null,
        },
      },
    }
    const delVendedor = await llamar(creado, vendedor, cuerpo)
    const delAdmin = await llamar(creado, sinAlcance, cuerpo)
    expect(delVendedor.status).toBe(403)
    expect(delVendedor.headers.get('www-authenticate') ?? '').not.toContain(
      'suitpay.escribir',
    )
    expect(delAdmin.status).toBe(403)
    const desafio = delAdmin.headers.get('www-authenticate') ?? ''
    expect(desafio).toContain('insufficient_scope')
    expect(desafio).toContain('scope="suitpay.escribir"')
    expect(await delAdmin.text()).not.toContain('"yaExistia"')
    await creado.handler.close()
  })

  it('crear_cotizacion persiste el uid del token y responde la cotización', async () => {
    memoria.documentos.set(admin.DOCUMENTOS.catalogoActual, {
      productos: [
        {
          codigo: 'C1',
          descripcion: 'CODO FG 1/2',
          unidad: 'NIU',
          precio: 1500,
          activo: true,
        },
      ],
    })
    const token = await firmar(privada, emisor, recurso.href, {
      firebase_uid: UID_ADMIN,
      scope: 'suitpay.escribir',
    })
    const creado = crearApp({
      host: '127.0.0.1',
      hostsPermitidos: ['127.0.0.1'],
      origenesPermitidos: ['127.0.0.1'],
      acceso: accesoDeAdmin(emisor, jwksUrl, recurso),
    })
    const respuesta = await llamar(creado, token, {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'crear_cotizacion',
        arguments: {
          clave: 'cotiz-uid-7f3c',
          lineas: [{ codigo: 'C1', cantidad: 2, precio: 1 }],
          cliente: null,
        },
      },
    })
    expect(respuesta.status).toBe(200)
    const mensaje = await mensajeRpc(respuesta)
    const cotizacion = {
      id: 'cotiz-uid-7f3c',
      numero: 1,
      total: 3000,
      yaExistia: false, // pragma: allowlist secret
    }
    expect(mensaje.result?.content?.[0]?.text).toBe(JSON.stringify(cotizacion))
    expect(mensaje.result?.structuredContent).toEqual(cotizacion)
    expect(
      memoria.documentos.get(
        `${admin.COLECCIONES.cotizaciones}/cotiz-uid-7f3c`,
      )?.['creadoPor'],
    ).toBe(UID_ADMIN)
    await creado.handler.close()
  })

  it('registrar_cliente persiste el uid del token y responde el alta', async () => {
    const token = await firmar(privada, emisor, recurso.href, {
      firebase_uid: UID_ADMIN,
      scope: 'suitpay.escribir',
    })
    const creado = crearApp({
      host: '127.0.0.1',
      hostsPermitidos: ['127.0.0.1'],
      origenesPermitidos: ['127.0.0.1'],
      acceso: accesoDeAdmin(emisor, jwksUrl, recurso),
    })
    const respuesta = await llamar(creado, token, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'registrar_cliente',
        arguments: {
          tipoDocumento: 'RUC',
          numeroDocumento: '20601234567',
          denominacion: 'Ferretería Norte',
        },
      },
    })
    expect(respuesta.status).toBe(200)
    const mensaje = await mensajeRpc(respuesta)
    const alta = {
      numeroDocumento: '20601234567',
      denominacion: 'Ferretería Norte',
      yaExistia: false, // pragma: allowlist secret
    }
    expect(mensaje.result?.content?.[0]?.text).toBe(JSON.stringify(alta))
    expect(mensaje.result?.structuredContent).toEqual(alta)
    expect(
      memoria.documentos.get(`${admin.COLECCIONES.clientes}/20601234567`)?.[
        'creadoPor'
      ],
    ).toBe(UID_ADMIN)
    await creado.handler.close()
  })
})

function accesoDeAdmin(
  emisor: string,
  jwksUrl: URL,
  recurso: URL,
): ConfiguracionDeAcceso {
  return {
    emisor,
    jwksUrl,
    recurso,
    claimUid: 'firebase_uid',
    cargarUsuario: async (uid) =>
      uid === UID_ADMIN
        ? { estado: 'admitida', ficha: { uid, rol: 'administrador' } }
        : { estado: 'rechazada' },
  }
}

function firmar(
  privada: CryptoKey,
  emisor: string,
  audiencia: string,
  claims: Record<string, string>,
) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: 'prueba' })
    .setIssuer(emisor)
    .setAudience(audiencia)
    .setIssuedAt()
    .setExpirationTime('2m')
    .sign(privada)
}

async function mensajeRpc(respuesta: Response): Promise<{
  result?: {
    isError?: boolean
    structuredContent?: Record<string, unknown>
    content?: ReadonlyArray<{ text?: string }>
  }
  error?: { message?: string }
}> {
  const texto = await respuesta.text()
  const tipo = respuesta.headers.get('content-type') ?? ''
  if (!tipo.includes('text/event-stream')) return JSON.parse(texto)
  const linea = texto
    .split('\n')
    .map((cada) => cada.trimEnd())
    .filter((cada) => cada.startsWith('data: {'))
    .at(-1)
  if (linea === undefined) {
    throw new Error(`la respuesta SSE no trae un mensaje JSON: ${texto}`)
  }
  return JSON.parse(linea.slice('data: '.length))
}

function llamar(
  creado: ReturnType<typeof crearApp>,
  token: string,
  cuerpo: unknown,
) {
  return creado.app.fetch(
    new Request('http://127.0.0.1/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        host: '127.0.0.1',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(cuerpo),
    }),
  )
}
