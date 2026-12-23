import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { z } from 'zod'
import { exigirIdentidad } from '../../server/auth/verificar.ts'
import { ErrorDeSuitPay, esErrorDeSuitPay } from '../../server/errores.ts'
import {
  leerImagenFotoWhatsApp,
  listarFotosWhatsApp,
  marcarFotoWhatsApp,
  quitarFotoWhatsApp,
} from '../../server/whatsapp/tablero.ts'
import { procesarLoteWhatsApp } from '../../server/whatsapp/lote.ts'
import { cargarFotoInternaWhatsApp } from '../../server/whatsapp/cargador.ts'
import { cargadorInternoWhatsAppPermitido } from '../../server/whatsapp/secretos.ts'
import { ESTADOS_DE_FOTO_WHATSAPP } from '../../domain/whatsapp/estados.ts'

const ROLES = ['cajero', 'administrador', 'jefe'] as const

export type ResultadoWhatsApp =
  | string
  | number
  | boolean
  | null
  | { readonly [clave: string]: ResultadoWhatsApp }
  | readonly ResultadoWhatsApp[]

export interface RespuestaWhatsApp {
  readonly ok: boolean
  readonly resultado?: ResultadoWhatsApp
  readonly error?: ReturnType<ErrorDeSuitPay['aRespuesta']>
}

function aResultado(valor: unknown): ResultadoWhatsApp {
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
    const salida: { [clave: string]: ResultadoWhatsApp } = {}
    for (const [clave, item] of Object.entries(valor)) {
      if (item === undefined) continue
      salida[clave] = aResultado(item)
    }
    return salida
  }
  return String(valor)
}

function envolver(trabajo: () => Promise<unknown>): Promise<RespuestaWhatsApp> {
  return trabajo()
    .then((resultado) => ({
      ok: true as const,
      resultado: aResultado(resultado),
    }))
    .catch((error: unknown) => {
      if (esErrorDeSuitPay(error)) {
        return { ok: false as const, error: error.aRespuesta() } // pragma: allowlist secret
      }
      console.error('[SuitPay] fallo en WhatsApp', error)
      return {
        ok: false as const, // pragma: allowlist secret
        error: new ErrorDeSuitPay('fallo_inesperado').aRespuesta(),
      }
    })
}

async function identidadCaja() {
  return exigirIdentidad(getRequestHeaders(), [...ROLES])
}

export const listarFotosWhatsAppFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      sucursal: z.enum(['lampa', 'paruro', 'todas']).optional(),
      sinTienda: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }) =>
    envolver(async () => {
      const identidad = await identidadCaja()
      return listarFotosWhatsApp(identidad, {
        sucursal: data.sucursal === 'todas' ? undefined : data.sucursal,
        sinTienda: data.sinTienda,
      })
    }),
  )

export const marcarFotoWhatsAppFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      fotoId: z.string().trim().min(1).max(700),
      estado: z.enum(ESTADOS_DE_FOTO_WHATSAPP),
    }),
  )
  .handler(async ({ data }) =>
    envolver(async () => {
      const identidad = await identidadCaja()
      await marcarFotoWhatsApp(identidad, data.fotoId, data.estado)
      return { status: 'ok' }
    }),
  )

export const quitarFotoWhatsAppFn = createServerFn({ method: 'POST' })
  .validator(z.object({ fotoId: z.string().trim().min(1).max(700) }))
  .handler(async ({ data }) =>
    envolver(async () => {
      const identidad = await identidadCaja()
      await quitarFotoWhatsApp(identidad, data.fotoId)
      return { status: 'ok' }
    }),
  )

export const leerImagenFotoWhatsAppFn = createServerFn({ method: 'POST' })
  .validator(z.object({ fotoId: z.string().trim().min(1).max(700) }))
  .handler(async ({ data }) =>
    envolver(async () => {
      const identidad = await identidadCaja()
      return leerImagenFotoWhatsApp(identidad, data.fotoId)
    }),
  )

export const procesarLoteWhatsAppFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      fotoIds: z.array(z.string().trim().min(1).max(700)).min(1).max(40),
      modo: z.enum(['ocr', 'ia']),
    }),
  )
  .handler(async ({ data }) =>
    envolver(async () => {
      const identidad = await identidadCaja()
      return procesarLoteWhatsApp(identidad, data.fotoIds, data.modo)
    }),
  )

export const cargarFotoInternaWhatsAppFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      mensajeId: z.string().trim().min(1).max(200),
      phoneNumberId: z.string().trim().min(1).max(80),
      nombrePerfil: z.string().trim().max(120),
      telefono: z.string().trim().max(32),
      mimeType: z.string().trim().min(1).max(80),
      base64: z.string().min(8).max(12_000_000),
    }),
  )
  .handler(async ({ data }) =>
    envolver(async () => {
      const identidad = await identidadCaja()
      return cargarFotoInternaWhatsApp(identidad, data)
    }),
  )

export const cargadorWhatsAppDisponibleFn = createServerFn({
  method: 'GET',
}).handler(async () =>
  envolver(async () => {
    await identidadCaja()
    return { disponible: cargadorInternoWhatsAppPermitido() }
  }),
)
