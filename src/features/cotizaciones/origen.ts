import { camposDeOrigen } from '../../domain/locales/mapa.ts'
import type { Local } from '../../domain/locales/mapa.ts'
import { leerMiLocalFn } from '../series/series.funciones.ts'

/** Local del creador. Si no se puede resolver, la cotización se guarda igual. */
export async function origenParaNuevaCotizacion(): Promise<{
  readonly local?: Local
  readonly establecimientoId?: string
}> {
  try {
    const respuesta = await leerMiLocalFn()
    if (!respuesta.ok || respuesta.resultado === undefined) return {}
    const campos = camposDeOrigen(respuesta.resultado)
    if (campos === null) return {}
    return campos
  } catch (error) {
    console.error('[SuitPay] cotización sin local', error)
    return {}
  }
}
