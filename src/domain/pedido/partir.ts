/**
 * Parte un pedido en dos mitades sin tocar catálogo, precios ni numeración.
 *
 * La cantidad se conserva en milésimas (la unidad de `normalizarCantidad`).
 * El importe no siempre: cada mitad llama a `calcularImporte`, que redondea
 * la línea al céntimo. Si las dos mitades caen en un .5, las dos suben y la
 * suma puede quedar **un céntimo por encima** del total original. No se
 * compensa: cambiar el precio o la cantidad pedida para esconder ese céntimo
 * haría que el mostrador cobrara otra cosa que la que el vendedor eligió.
 * Con varias líneas partidas el descuadre se acumula, a lo más un céntimo
 * por línea.
 */

import { normalizarCantidad } from '../totales/calculo.ts'
import type { LineaDePedido } from '../totales/calculo.ts'

/** Milésimas: tres decimales, la misma resolución que `normalizarCantidad`. */
const MILES = 1000

/**
 * Tope del descuadre de `calcularTotal` al partir una línea. Sale de
 * `Math.round`: dos mitades pueden aportar +0,5 céntimo cada una.
 */
export const HOLGURA_DE_CENTIMO_POR_LINEA_PARTIDA = 1

export interface RepartoDeLinea {
  /** Código de la línea en el pedido. En un pedido no se repite. */
  readonly codigo: string
  /**
   * Cantidad que se queda en el workspace activo. `0` mueve la línea entera;
   * la cantidad original la deja entera; un valor intermedio la parte.
   */
  readonly seQueda: number
}

export type ErrorDePartir =
  | { readonly tipo: 'cantidad_invalida'; readonly codigo: string }
  | { readonly tipo: 'codigo_duplicado'; readonly codigo: string }
  | { readonly tipo: 'reparto_ajeno'; readonly codigo: string }
  | { readonly tipo: 'reparto_incompleto'; readonly codigo: string }
  | { readonly tipo: 'mitad_vacia' }

export type RepartoCalculado = {
  readonly ok: true
  readonly propias: readonly LineaDePedido[]
  readonly ajenas: readonly LineaDePedido[]
}

export type ResultadoDePartir =
  RepartoCalculado | { readonly ok: false; readonly error: ErrorDePartir }

function milesimas(cantidad: number): number | null {
  if (!Number.isFinite(cantidad)) return null
  return Math.round(cantidad * MILES)
}

function desdeMilesimas(miles: number): number {
  return normalizarCantidad(miles / MILES)
}

function copiarConCantidad(linea: LineaDePedido, miles: number): LineaDePedido {
  return { ...linea, cantidad: desdeMilesimas(miles) }
}

/**
 * Reparte cada línea según `seQueda`, sin exigir que ambas mitades tengan
 * líneas. Sirve para los subtotales en vivo. No muta `lineas` ni `reparto`.
 */
export function repartirCantidades(
  lineas: readonly LineaDePedido[],
  reparto: readonly RepartoDeLinea[],
): ResultadoDePartir {
  const codigos = new Set<string>()
  for (const linea of lineas) {
    if (codigos.has(linea.codigo)) {
      return {
        ok: false,
        error: { tipo: 'codigo_duplicado', codigo: linea.codigo },
      }
    }
    codigos.add(linea.codigo)
  }

  const seQuedaPorCodigo = new Map<string, number>()
  for (const cada of reparto) {
    if (seQuedaPorCodigo.has(cada.codigo)) {
      return {
        ok: false,
        error: { tipo: 'codigo_duplicado', codigo: cada.codigo },
      }
    }
    seQuedaPorCodigo.set(cada.codigo, cada.seQueda)
  }

  for (const codigo of seQuedaPorCodigo.keys()) {
    if (!codigos.has(codigo)) {
      return { ok: false, error: { tipo: 'reparto_ajeno', codigo } }
    }
  }

  const propias: LineaDePedido[] = []
  const ajenas: LineaDePedido[] = []

  for (const linea of lineas) {
    const pedida = seQuedaPorCodigo.get(linea.codigo)
    if (pedida === undefined) {
      return {
        ok: false,
        error: { tipo: 'reparto_incompleto', codigo: linea.codigo },
      }
    }
    const origen = milesimas(linea.cantidad)
    const queda = milesimas(pedida)
    if (
      origen === null ||
      queda === null ||
      origen < 0 ||
      queda < 0 ||
      queda > origen
    ) {
      return {
        ok: false,
        error: { tipo: 'cantidad_invalida', codigo: linea.codigo },
      }
    }
    const seVa = origen - queda
    if (queda > 0) propias.push(copiarConCantidad(linea, queda))
    if (seVa > 0) ajenas.push(copiarConCantidad(linea, seVa))
  }

  return { ok: true, propias, ajenas }
}

/**
 * Parte el pedido. Falla, sin devolver mitades, si una de las dos quedaría
 * vacía o si el reparto no es exactamente las líneas de origen.
 */
export function partirPedido(
  lineas: readonly LineaDePedido[],
  reparto: readonly RepartoDeLinea[],
): ResultadoDePartir {
  const calculado = repartirCantidades(lineas, reparto)
  if (!calculado.ok) return calculado
  if (calculado.propias.length === 0 || calculado.ajenas.length === 0) {
    return { ok: false, error: { tipo: 'mitad_vacia' } }
  }
  return calculado
}
