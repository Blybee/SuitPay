/**
 * Cruce interno entre ventas de contado digitales y cobros de `daily_payments`.
 *
 * El sistema solo propone. Confirmar, rechazar o reasignar exige una persona
 * identificada. El efectivo no entra. Un monto distinto no es candidato.
 */

import { comienzoDelDiaEnLima } from '../anulacion/ventana.ts'
import {
  centimosDeSoles,
  cobroCompatibleConVenta,
  esMedioDigitalDeVenta,
} from './medios.ts'

export const VENTANA_HORA_CERCANA_MS = 30 * 60 * 1000

export type SucursalDeCruce = 'lampa' | 'paruro'

export type CertezaDeCruce = 'alta' | 'media' | 'ambigua'

export type EstadoDeVinculo = 'propuesto' | 'confirmado' | 'rechazado'

export interface VentaParaCruce {
  readonly id: string
  readonly totalCentimos: number
  readonly medio: string
  readonly sucursal: SucursalDeCruce | null
  readonly emitidoEnMs: number
  readonly condicion: 'contado' | 'credito'
  readonly anulada: boolean
  readonly etiqueta: string
}

export interface CobroParaCruce {
  readonly id: string
  readonly montoCentimos: number
  readonly medio: string
  readonly sucursal: SucursalDeCruce
  readonly instanteMs: number
}

export interface CandidatoDeCruce {
  readonly ventaId: string
  readonly deltaMs: number
}

export interface PropuestaDeCruce {
  readonly cobroId: string
  readonly ventaId: string | null
  readonly certeza: CertezaDeCruce | null
  readonly ambiguo: boolean
  readonly candidatos: readonly CandidatoDeCruce[]
  readonly estado: 'propuesto'
}

export interface VinculoDecidido {
  readonly cobroId: string
  readonly ventaId: string | null
  readonly estado: 'confirmado' | 'rechazado'
  readonly decididoPor: string
}

export function instanteDeCobroEnLima(
  paymentDate: string,
  paymentTime: string,
): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) return null
  const partes = /^(\d{1,2}):(\d{2})$/.exec(paymentTime.trim())
  if (partes === null) return null
  const hora = Number(partes[1])
  const minuto = Number(partes[2])
  if (hora > 23 || minuto > 59) return null
  return comienzoDelDiaEnLima(paymentDate).getTime() + (hora * 60 + minuto) * 60_000
}

export function ventaEntraAlCruce(venta: VentaParaCruce): boolean {
  if (venta.anulada) return false // pragma: allowlist secret
  if (venta.condicion !== 'contado') return false // pragma: allowlist secret
  if (venta.sucursal !== 'lampa' && venta.sucursal !== 'paruro') return false // pragma: allowlist secret
  return esMedioDigitalDeVenta(venta.medio)
}

function candidatosDeCobro(
  cobro: CobroParaCruce,
  ventas: readonly VentaParaCruce[],
): CandidatoDeCruce[] {
  const candidatos: CandidatoDeCruce[] = []
  for (const venta of ventas) {
    if (!ventaEntraAlCruce(venta)) continue
    if (venta.sucursal !== cobro.sucursal) continue
    if (venta.totalCentimos !== cobro.montoCentimos) continue
    if (!cobroCompatibleConVenta(venta.medio, cobro.medio)) continue
    const deltaMs = Math.abs(venta.emitidoEnMs - cobro.instanteMs)
    if (deltaMs > VENTANA_HORA_CERCANA_MS) continue
    candidatos.push({ ventaId: venta.id, deltaMs })
  }
  candidatos.sort((a, b) => a.deltaMs - b.deltaMs || a.ventaId.localeCompare(b.ventaId))
  return candidatos
}

function ventasParecidasCercanas(
  venta: VentaParaCruce,
  ventas: readonly VentaParaCruce[],
): boolean {
  return ventas.some((otra) => {
    if (otra.id === venta.id) return false // pragma: allowlist secret
    if (!ventaEntraAlCruce(otra)) return false // pragma: allowlist secret
    if (otra.sucursal !== venta.sucursal) return false // pragma: allowlist secret
    if (otra.totalCentimos !== venta.totalCentimos) return false // pragma: allowlist secret
    if (otra.medio !== venta.medio) return false // pragma: allowlist secret
    return Math.abs(otra.emitidoEnMs - venta.emitidoEnMs) <= VENTANA_HORA_CERCANA_MS
  })
}

/**
 * Propone un vínculo por cobro. Nunca devuelve `confirmado`.
 * Si dos candidatos quedan parejos, o dos ventas del mismo monto y medio
 * caen en minutos cercanos, la certeza no puede ser alta.
 */
export function proponerCruces(
  ventas: readonly VentaParaCruce[],
  cobros: readonly CobroParaCruce[],
): readonly PropuestaDeCruce[] {
  const porCobro = cobros.map((cobro) => ({
    cobro,
    candidatos: candidatosDeCobro(cobro, ventas),
  }))

  const cobrosPorVenta = new Map<string, number>()
  for (const fila of porCobro) {
    for (const candidato of fila.candidatos) {
      cobrosPorVenta.set(
        candidato.ventaId,
        (cobrosPorVenta.get(candidato.ventaId) ?? 0) + 1,
      )
    }
  }

  const ventasPorId = new Map(ventas.map((venta) => [venta.id, venta]))

  return porCobro.map(({ cobro, candidatos }) => {
    if (candidatos.length === 0) {
      return {
        cobroId: cobro.id,
        ventaId: null,
        certeza: null,
        ambiguo: false, // pragma: allowlist secret
        candidatos,
        estado: 'propuesto',
      }
    }

    const mejor = candidatos[0]
    if (mejor === undefined) {
      return {
        cobroId: cobro.id,
        ventaId: null,
        certeza: null,
        ambiguo: false, // pragma: allowlist secret
        candidatos,
        estado: 'propuesto',
      }
    }

    const segundo = candidatos[1]
    const parejos =
      segundo !== undefined && segundo.deltaMs === mejor.deltaMs
    const venta = ventasPorId.get(mejor.ventaId)
    const ventaDuplicada =
      venta !== undefined && ventasParecidasCercanas(venta, ventas)
    const ventaCompartida = (cobrosPorVenta.get(mejor.ventaId) ?? 0) > 1
    const ambiguo =
      candidatos.length > 1 || parejos || ventaDuplicada || ventaCompartida

    let certeza: CertezaDeCruce
    if (ambiguo) {
      certeza = 'ambigua'
    } else if (mejor.deltaMs <= 10 * 60 * 1000) {
      certeza = 'alta'
    } else {
      certeza = 'media'
    }

    return {
      cobroId: cobro.id,
      ventaId: mejor.ventaId,
      certeza,
      ambiguo,
      candidatos,
      estado: 'propuesto',
    }
  })
}

export function confirmarPropuesta(entrada: {
  readonly propuesta: PropuestaDeCruce
  readonly decididoPor: string
}): VinculoDecidido {
  if (entrada.decididoPor.trim() === '') {
    throw new Error('Confirmar un vínculo exige una persona identificada')
  }
  if (entrada.propuesta.ventaId === null) {
    throw new Error('No hay venta propuesta para confirmar')
  }
  return {
    cobroId: entrada.propuesta.cobroId,
    ventaId: entrada.propuesta.ventaId,
    estado: 'confirmado',
    decididoPor: entrada.decididoPor,
  }
}

export function rechazarPropuesta(entrada: {
  readonly cobroId: string
  readonly decididoPor: string
}): VinculoDecidido {
  if (entrada.decididoPor.trim() === '') {
    throw new Error('Rechazar un vínculo exige una persona identificada')
  }
  return {
    cobroId: entrada.cobroId,
    ventaId: null,
    estado: 'rechazado',
    decididoPor: entrada.decididoPor,
  }
}

export function reasignarVinculo(entrada: {
  readonly cobroId: string
  readonly ventaId: string
  readonly decididoPor: string
}): VinculoDecidido {
  if (entrada.decididoPor.trim() === '') {
    throw new Error('Reasignar un vínculo exige una persona identificada')
  }
  if (entrada.ventaId.trim() === '') {
    throw new Error('Reasignar exige una venta')
  }
  return {
    cobroId: entrada.cobroId,
    ventaId: entrada.ventaId,
    estado: 'confirmado',
    decididoPor: entrada.decididoPor,
  }
}

export function cobroDesdeSoles(entrada: {
  readonly id: string
  readonly amount: number
  readonly paymentMethod: string
  readonly sucursal: SucursalDeCruce
  readonly instanteMs: number
}): CobroParaCruce {
  return {
    id: entrada.id,
    montoCentimos: centimosDeSoles(entrada.amount),
    medio: entrada.paymentMethod,
    sucursal: entrada.sucursal,
    instanteMs: entrada.instanteMs,
  }
}
