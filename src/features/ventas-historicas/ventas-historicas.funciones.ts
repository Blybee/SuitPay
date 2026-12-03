import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { z } from 'zod'
import { LOCALES_HISTORICOS } from '../../domain/ventas-historicas/tipos.ts'
import { exigirIdentidad } from '../../server/auth/verificar.ts'
import { ErrorDeSuitPay, esErrorDeSuitPay } from '../../server/errores.ts'
import type {
  MesConsultado,
  ResumenDeAnio,
} from '../../server/ventas-historicas/leer.ts'
import type { ResultadoDeImportacion } from '../../server/ventas-historicas/persistir.ts'
import type { VistaDeCuadre } from '../../server/ventas-historicas/preparar.ts'
import {
  confirmarVentasHistoricas,
  consultarMesHistorico,
  consultarResumenesHistoricos,
  previsualizarVentasHistoricas,
} from '../../server/ventas-historicas/operaciones.ts'

export type { VistaDeCuadre, MesConsultado, ResumenDeAnio }

const esquemaPdf = z.object({
  pdfBase64: z.string().min(8).max(32_000_000),
})

const esquemaLocal = z.object({
  local: z.enum(LOCALES_HISTORICOS),
})

const esquemaMes = z.object({
  local: z.enum(LOCALES_HISTORICOS),
  periodo: z.string().regex(/^\d{4}-\d{2}$/),
})

function bytesDeBase64(texto: string): Uint8Array {
  const limpio = texto.replace(/^data:application\/pdf;base64,/, '')
  return new Uint8Array(Buffer.from(limpio, 'base64'))
}

interface RespuestaVista {
  readonly ok: boolean
  readonly vista?: VistaDeCuadre
  readonly error?: ReturnType<ErrorDeSuitPay['aRespuesta']>
}

interface RespuestaGuardado {
  readonly ok: boolean
  readonly resultado?: ResultadoDeImportacion
  readonly error?: ReturnType<ErrorDeSuitPay['aRespuesta']>
}

interface RespuestaResumenes {
  readonly ok: boolean
  readonly resumenes?: readonly ResumenDeAnio[]
  readonly error?: ReturnType<ErrorDeSuitPay['aRespuesta']>
}

interface RespuestaMes {
  readonly ok: boolean
  readonly mes?: MesConsultado | null
  readonly error?: ReturnType<ErrorDeSuitPay['aRespuesta']>
}

function responder<T extends { ok: boolean }>(error: unknown, vacio: T): T {
  if (esErrorDeSuitPay(error)) {
    return { ...vacio, ok: false, error: error.aRespuesta() } // pragma: allowlist secret
  }
  console.error('[SuitPay] fallo en ventas históricas', error)
  return {
    ...vacio,
    ok: false, // pragma: allowlist secret
    error: new ErrorDeSuitPay('fallo_inesperado').aRespuesta(),
  }
}

export const previsualizarVentasHistoricasFn = createServerFn({
  method: 'POST',
})
  .validator(esquemaPdf)
  .handler(async ({ data }): Promise<RespuestaVista> => {
    try {
      const identidad = await exigirIdentidad(getRequestHeaders(), [
        'administrador',
      ])
      const vista = await previsualizarVentasHistoricas(
        bytesDeBase64(data.pdfBase64),
        identidad,
      )
      return { ok: true, vista }
    } catch (error) {
      return responder(error, { ok: false }) // pragma: allowlist secret
    }
  })

export const confirmarVentasHistoricasFn = createServerFn({ method: 'POST' })
  .validator(esquemaPdf)
  .handler(async ({ data }): Promise<RespuestaGuardado> => {
    try {
      const identidad = await exigirIdentidad(getRequestHeaders(), [
        'administrador',
      ])
      const resultado = await confirmarVentasHistoricas(
        bytesDeBase64(data.pdfBase64),
        identidad,
      )
      return { ok: true, resultado }
    } catch (error) {
      return responder(error, { ok: false }) // pragma: allowlist secret
    }
  })

export const consultarResumenesHistoricosFn = createServerFn({ method: 'POST' })
  .validator(esquemaLocal)
  .handler(async ({ data }): Promise<RespuestaResumenes> => {
    try {
      const identidad = await exigirIdentidad(getRequestHeaders(), [
        'administrador',
        'jefe',
      ])
      const resumenes = await consultarResumenesHistoricos(
        data.local,
        identidad,
      )
      return { ok: true, resumenes }
    } catch (error) {
      return responder(error, { ok: false }) // pragma: allowlist secret
    }
  })

export const consultarMesHistoricoFn = createServerFn({ method: 'POST' })
  .validator(esquemaMes)
  .handler(async ({ data }): Promise<RespuestaMes> => {
    try {
      const identidad = await exigirIdentidad(getRequestHeaders(), [
        'administrador',
        'jefe',
      ])
      const mes = await consultarMesHistorico(
        data.local,
        data.periodo,
        identidad,
      )
      return { ok: true, mes }
    } catch (error) {
      return responder(error, { ok: false }) // pragma: allowlist secret
    }
  })
