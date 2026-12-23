import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { z } from 'zod'
import { exigirIdentidad } from '../../server/auth/verificar.ts'
import { ErrorDeSuitPay, esErrorDeSuitPay } from '../../server/errores.ts'
import { exigirActorDeCaja } from '../../server/escaner/actor.ts'
import {
  procesarImagenVision,
  registrarPagoGemini,
  registrarPagoSaloOcr,
} from '../../server/escaner/registrar-ocr.ts'
import {
  cancelarYapePendiente,
  crearYapePendiente,
  resolverYapeDuda,
} from '../../server/escaner/yape-pendientes.ts'
import {
  borrarCobro,
  verificarCobroManual,
} from '../../server/escaner/cobros.ts'
import { hashDeviceToken } from '../../server/escaner/token-dispositivo.ts'
import { bd, COLECCIONES } from '../../server/firebase/admin.ts'
import { randomBytes } from 'node:crypto'

const ROLES_ESCANER = ['cajero', 'administrador', 'jefe'] as const

export type ResultadoEscaner =
  | string
  | number
  | boolean
  | null
  | { readonly [clave: string]: ResultadoEscaner }
  | readonly ResultadoEscaner[]

export interface RespuestaEscaner {
  readonly ok: boolean
  readonly status?: string
  readonly resultado?: ResultadoEscaner
  readonly error?: ReturnType<ErrorDeSuitPay['aRespuesta']>
}

function aResultado(valor: unknown): ResultadoEscaner {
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
    const salida: { [clave: string]: ResultadoEscaner } = {}
    for (const [clave, item] of Object.entries(valor)) {
      if (item === undefined) continue
      salida[clave] = aResultado(item)
    }
    return salida
  }
  return String(valor)
}

function envolver(trabajo: () => Promise<unknown>): Promise<RespuestaEscaner> {
  return trabajo()
    .then((resultado) => ({ ok: true as const, resultado: aResultado(resultado) }))
    .catch((error: unknown) => {
      if (esErrorDeSuitPay(error)) {
        return { ok: false as const, error: error.aRespuesta() } // pragma: allowlist secret
      }
      console.error('[SuitPay] fallo en escáner', error)
      return {
        ok: false as const, // pragma: allowlist secret
        error: new ErrorDeSuitPay('fallo_inesperado').aRespuesta(),
      }
    })
}

async function actorActual() {
  const identidad = await exigirIdentidad(getRequestHeaders(), [
    ...ROLES_ESCANER,
  ])
  return { identidad, actor: await exigirActorDeCaja(identidad) }
}

export const registrarPagoSaloOcrFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      filePath: z.string().trim().min(1).max(300),
      rawText: z.string().max(20_000),
    }),
  )
  .handler(async ({ data }) =>
    envolver(async () => {
      const { actor } = await actorActual()
      return registrarPagoSaloOcr(actor, data.filePath, data.rawText)
    }),
  )

export const procesarImagenVisionFn = createServerFn({ method: 'POST' })
  .validator(z.object({ filePath: z.string().trim().min(1).max(300) }))
  .handler(async ({ data }) =>
    envolver(async () => {
      const { actor } = await actorActual()
      return procesarImagenVision(actor, data.filePath)
    }),
  )

export const registrarPagoGeminiFn = createServerFn({ method: 'POST' })
  .validator(z.object({ filePath: z.string().trim().min(1).max(300) }))
  .handler(async ({ data }) =>
    envolver(async () => {
      const { actor } = await actorActual()
      return registrarPagoGemini(actor, data.filePath)
    }),
  )

export const crearYapePendienteFn = createServerFn({ method: 'POST' })
  .validator(z.object({ amount: z.number().positive() }))
  .handler(async ({ data }) =>
    envolver(async () => {
      const { actor } = await actorActual()
      return crearYapePendiente(actor, data.amount)
    }),
  )

export const cancelarYapePendienteFn = createServerFn({ method: 'POST' })
  .validator(z.object({ pendingId: z.string().trim().min(1).max(200) }))
  .handler(async ({ data }) =>
    envolver(async () => {
      const { actor } = await actorActual()
      return cancelarYapePendiente(actor, data.pendingId)
    }),
  )

export const resolverYapeDudaFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      pendingId: z.string().trim().min(1).max(200),
      notificationId: z.string().trim().min(1).max(200),
    }),
  )
  .handler(async ({ data }) =>
    envolver(async () => {
      const { actor } = await actorActual()
      return resolverYapeDuda(actor, data.pendingId, data.notificationId)
    }),
  )

export const verificarCobroManualFn = createServerFn({ method: 'POST' })
  .validator(z.object({ paymentId: z.string().trim().min(1).max(200) }))
  .handler(async ({ data }) =>
    envolver(async () => {
      const identidad = await exigirIdentidad(getRequestHeaders(), [
        ...ROLES_ESCANER,
      ])
      await verificarCobroManual(identidad, data.paymentId)
      return { status: 'verified' }
    }),
  )

export const borrarCobroFn = createServerFn({ method: 'POST' })
  .validator(z.object({ paymentId: z.string().trim().min(1).max(200) }))
  .handler(async ({ data }) =>
    envolver(async () => {
      const identidad = await exigirIdentidad(getRequestHeaders(), [
        'cajero',
        'administrador',
      ])
      await borrarCobro(identidad, data.paymentId)
      return { status: 'deleted' }
    }),
  )

export const leerSucursalDeCajaFn = createServerFn({ method: 'GET' }).handler(
  async () =>
    envolver(async () => {
      const { actor } = await actorActual()
      return { sucursal: actor.sucursal }
    }),
)

/** Alta del listener. Devuelve el token en claro una sola vez; no se persiste. */
export const registrarDispositivoYapeFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      deviceId: z
        .string()
        .trim()
        .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/),
    }),
  )
  .handler(async ({ data }) =>
    envolver(async () => {
      await exigirIdentidad(getRequestHeaders(), ['administrador'])
      const token = randomBytes(32).toString('hex')
      await bd()
        .collection(COLECCIONES.yapeDispositivos)
        .doc(data.deviceId)
        .set({
          tokenHash: hashDeviceToken(token),
          active: true,
        })
      return { deviceId: data.deviceId, token }
    }),
  )
