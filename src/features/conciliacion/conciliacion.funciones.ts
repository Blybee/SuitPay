import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { z } from 'zod'
import { exigirIdentidad } from '../../server/auth/verificar.ts'
import { ErrorDeSuitPay, esErrorDeSuitPay } from '../../server/errores.ts'
import {
  confirmarVinculoDeCobro,
  listarPagosRecibidos,
  rechazarVinculoDeCobro,
  vincularCobroAMano,
} from '../../server/conciliacion/vinculos.ts'

const ROLES_CAJA = ['cajero', 'administrador', 'jefe'] as const

export type ResultadoConciliacion =
  | string
  | number
  | boolean
  | null
  | { readonly [clave: string]: ResultadoConciliacion }
  | readonly ResultadoConciliacion[]

export interface RespuestaConciliacion {
  readonly ok: boolean
  readonly resultado?: ResultadoConciliacion
  readonly error?: ReturnType<ErrorDeSuitPay['aRespuesta']>
}

function aResultado(valor: unknown): ResultadoConciliacion {
  if (
    valor === null ||
    typeof valor === 'string' ||
    typeof valor === 'number' ||
    typeof valor === 'boolean'
  ) {
    return valor
  }
  if (Array.isArray(valor)) return valor.map(aResultado)
  if (typeof valor === 'object') {
    const salida: { [clave: string]: ResultadoConciliacion } = {}
    for (const [clave, item] of Object.entries(valor)) {
      if (item === undefined) continue
      salida[clave] = aResultado(item)
    }
    return salida
  }
  return String(valor)
}

function envolver(
  trabajo: () => Promise<unknown>,
): Promise<RespuestaConciliacion> {
  return trabajo()
    .then((resultado) => ({ ok: true as const, resultado: aResultado(resultado) }))
    .catch((error: unknown) => {
      if (esErrorDeSuitPay(error)) {
        return { ok: false as const, error: error.aRespuesta() } // pragma: allowlist secret
      }
      console.error('[SuitPay] fallo en conciliación', error)
      return {
        ok: false as const, // pragma: allowlist secret
        error: new ErrorDeSuitPay('fallo_inesperado').aRespuesta(),
      }
    })
}

async function identidadDeCaja() {
  return exigirIdentidad(getRequestHeaders(), [...ROLES_CAJA])
}

export const listarPagosRecibidosFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      sucursal: z.enum(['lampa', 'paruro']).optional(),
    }),
  )
  .handler(async ({ data }) =>
    envolver(async () => {
      const identidad = await identidadDeCaja()
      return listarPagosRecibidos(identidad, data)
    }),
  )

export const confirmarVinculoFn = createServerFn({ method: 'POST' })
  .validator(z.object({ paymentId: z.string().trim().min(1).max(200) }))
  .handler(async ({ data }) =>
    envolver(async () => {
      const identidad = await identidadDeCaja()
      await confirmarVinculoDeCobro(identidad, data.paymentId)
      return { status: 'confirmado' }
    }),
  )

export const rechazarVinculoFn = createServerFn({ method: 'POST' })
  .validator(z.object({ paymentId: z.string().trim().min(1).max(200) }))
  .handler(async ({ data }) =>
    envolver(async () => {
      const identidad = await identidadDeCaja()
      await rechazarVinculoDeCobro(identidad, data.paymentId)
      return { status: 'rechazado' }
    }),
  )

export const vincularCobroAManoFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      paymentId: z.string().trim().min(1).max(200),
      ventaId: z.string().trim().min(1).max(200),
    }),
  )
  .handler(async ({ data }) =>
    envolver(async () => {
      const identidad = await identidadDeCaja()
      await vincularCobroAMano(identidad, data)
      return { status: 'vinculado' }
    }),
  )
