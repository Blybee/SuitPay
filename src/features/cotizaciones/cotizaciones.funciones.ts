import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { z } from 'zod'
import { exigirIdentidad } from '../../server/auth/verificar.ts'
import { backfillLocalDeCotizaciones } from '../../server/cotizaciones/backfill-local.ts'
import type { InformeDeBackfill } from '../../server/cotizaciones/backfill-local.ts'
import { ErrorDeSuitPay, esErrorDeSuitPay } from '../../server/errores.ts'
import { reservarNumeroCotizacion } from '../../server/cotizaciones/numerar.ts'

/**
 * Puerta del cliente hacia la numeración de cotizaciones.
 * El número lo reserva el servidor; el documento lo escribe el cliente.
 */

export interface RespuestaDeNumero {
  readonly ok: boolean
  readonly numero?: number
  readonly error?: ReturnType<ErrorDeSuitPay['aRespuesta']>
}

export interface RespuestaDeBackfill {
  readonly ok: boolean
  readonly informe?: InformeDeBackfill
  readonly error?: ReturnType<ErrorDeSuitPay['aRespuesta']>
}

/**
 * Rellena el local de las cotizaciones pendientes a partir de su creador.
 * Sin `aplicar` solo informa. Repetirlo no cambia las que ya tienen local.
 */
export const backfillLocalCotizacionesFn = createServerFn({ method: 'POST' })
  .validator(z.object({ aplicar: z.boolean() }))
  .handler(async ({ data }): Promise<RespuestaDeBackfill> => {
    try {
      await exigirIdentidad(getRequestHeaders(), ['administrador'])
      const informe = await backfillLocalDeCotizaciones({
        aplicar: data.aplicar,
      })
      return { ok: true, informe }
    } catch (error) {
      if (esErrorDeSuitPay(error)) {
        return { ok: !1, error: error.aRespuesta() }
      }
      console.error('[SuitPay] fallo en el backfill de local', error)
      return {
        ok: !1,
        error: new ErrorDeSuitPay('fallo_inesperado').aRespuesta(),
      }
    }
  })

export const reservarNumeroCotizacionFn = createServerFn({
  method: 'POST',
}).handler(async (): Promise<RespuestaDeNumero> => {
  try {
    await exigirIdentidad(getRequestHeaders(), ['vendedor', 'administrador'])
    const numero = await reservarNumeroCotizacion()
    return { ok: true, numero }
  } catch (error) {
    if (esErrorDeSuitPay(error)) {
      return { ok: false, error: error.aRespuesta() }
    }
    console.error('[SuitPay] fallo al numerar cotización', error)
    return {
      ok: false,
      error: new ErrorDeSuitPay('fallo_inesperado').aRespuesta(),
    }
  }
})
