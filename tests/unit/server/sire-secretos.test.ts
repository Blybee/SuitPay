import { describe, expect, it } from 'vitest'
import { ErrorDeSuitPay } from '#/server/errores.ts'
import {
  AlmacenDeSecretosEnMemoria,
  AlmacenSecretManager,
  ID_SECRETO_SOL,
} from '#/server/sire/secretos.ts'
import type { CredencialesSol } from '#/server/sire/secretos.ts'

const CREDENCIALES: CredencialesSol = {
  usuarioSol: 'USUARIO',
  claveSol: 'CLAVE-SECRETA-NO-MOSTRAR',
  clientId: 'client-id-1234',
  clientSecret: 'secret-value-1234',
}

describe('credenciales SOL', () => {
  it('el estado público no contiene la clave y la lectura de servidor sí', async () => {
    const almacen = new AlmacenDeSecretosEnMemoria(
      () => new Date('2026-03-01T00:00:00.000Z'),
    )
    const estado = await almacen.guardar(CREDENCIALES)
    const publico = JSON.stringify(estado)
    expect(publico).not.toContain('CLAVE-SECRETA-NO-MOSTRAR')
    expect(publico).not.toContain('secret-value-1234')
    expect(estado).toEqual({
      configurada: true,
      actualizadaEn: '2026-03-01T00:00:00.000Z',
    })
    expect((await almacen.leer())?.claveSol).toBe('CLAVE-SECRETA-NO-MOSTRAR')

    const reemplazo = await almacen.guardar({
      ...CREDENCIALES,
      claveSol: 'CLAVE-NUEVA',
    })
    expect(reemplazo.configurada).toBe(true)
    expect((await almacen.leer())?.claveSol).toBe('CLAVE-NUEVA')
  })

  it('no crea el secreto si Secret Manager responde 404', async () => {
    const posts: string[] = []
    const fetchImpl: typeof fetch = async (entrada, init) => {
      const url = String(entrada)
      if (init?.method === 'POST') posts.push(url)
      return new Response('', { status: 404 })
    }
    const almacen = new AlmacenSecretManager({
      projectId: 'demo-suitpay',
      token: async () => 'token-de-prueba',
      fetch: fetchImpl,
    })
    await expect(almacen.guardar(CREDENCIALES)).rejects.toBeInstanceOf(
      ErrorDeSuitPay,
    )
    await expect(almacen.guardar(CREDENCIALES)).rejects.toThrow(
      /SUITPAY_SOL_SIRE/,
    )
    await expect(almacen.guardar(CREDENCIALES)).rejects.toThrow(/Ley 29733/)
    expect(posts).toEqual([])
    expect(ID_SECRETO_SOL).toBe('SUITPAY_SOL_SIRE')
  })
})
