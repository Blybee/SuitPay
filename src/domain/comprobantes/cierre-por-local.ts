import { diaEnLima } from '../anulacion/ventana.ts'
import type { Local } from '../locales/mapa.ts'
import { solesDesdeCentimos } from '../totales/calculo.ts'

export interface TotalesDeUnLocal {
  readonly boleta: number
  readonly factura: number
  readonly notaVenta: number
  readonly total: number
  readonly cantidad: number
}

export interface CierrePorLocal {
  readonly lampa: TotalesDeUnLocal
  readonly paruro: TotalesDeUnLocal
  readonly sinLocal: TotalesDeUnLocal
  /** Lampa + Paruro. El historial sin local no entra. */
  readonly totalAmbosCentimos: number
}

interface Acumulado {
  boleta: number
  factura: number
  notaVenta: number
  total: number
  cantidad: number
}

function vacio(): Acumulado {
  return { boleta: 0, factura: 0, notaVenta: 0, total: 0, cantidad: 0 }
}

function sumar(
  destino: Acumulado,
  tipo: 'boleta' | 'factura' | 'nota_venta',
  total: number,
): void {
  if (tipo === 'boleta') destino.boleta += total
  else if (tipo === 'factura') destino.factura += total
  else destino.notaVenta += total
  destino.total += total
  destino.cantidad += 1
}

/**
 * Totales de cierre. Anulados, guías y documentos internos no suman.
 * Una fila sin local no se atribuye a Lampa ni a Paruro.
 */
export function cierrePorLocal(
  items: readonly {
    readonly estado: string
    readonly tipoDocumento: string
    readonly total: number
    readonly local?: Local | null
  }[],
): CierrePorLocal {
  const lampa = vacio()
  const paruro = vacio()
  const sinLocal = vacio()
  for (const cada of items) {
    if (cada.estado === 'anulado') continue
    if (
      cada.tipoDocumento !== 'boleta' &&
      cada.tipoDocumento !== 'factura' &&
      cada.tipoDocumento !== 'nota_venta'
    ) {
      continue
    }
    const destino =
      cada.local === 'lampa'
        ? lampa
        : cada.local === 'paruro'
          ? paruro
          : sinLocal
    sumar(destino, cada.tipoDocumento, cada.total)
  }
  return {
    lampa,
    paruro,
    sinLocal,
    totalAmbosCentimos: lampa.total + paruro.total,
  }
}

export interface ComprobanteParaVentasDeCierre {
  readonly estado: string
  readonly tipoDocumento: string
  readonly total: number
  readonly local?: Local | null
  readonly emitidoEn: Date
}

const TIPOS_DE_VENTA = new Set(['boleta', 'factura', 'nota_venta'])

/**
 * Ventas del día de una sucursal, en céntimos.
 *
 * Entran boleta, factura y nota de venta emitidas ese día en Lima, del local
 * pedido. Anulados, guías e internos no suman. SuitPay no emite notas de
 * crédito; si aparece un documento `nota_credito` de esa sucursal y día, se
 * resta su importe.
 */
export function ventasDelDiaDeSucursal(
  items: readonly ComprobanteParaVentasDeCierre[],
  sucursal: Local,
  dateKey: string,
): number {
  let total = 0
  for (const cada of items) {
    if (cada.local !== sucursal) continue
    if (diaEnLima(cada.emitidoEn) !== dateKey) continue
    if (cada.estado === 'anulado') continue
    if (cada.tipoDocumento === 'nota_credito') {
      total -= Math.abs(cada.total)
      continue
    }
    if (!TIPOS_DE_VENTA.has(cada.tipoDocumento)) continue
    total += cada.total
  }
  return total
}

export function ventasDelDiaDeSucursalEnSoles(
  items: readonly ComprobanteParaVentasDeCierre[],
  sucursal: Local,
  dateKey: string,
): number {
  return solesDesdeCentimos(ventasDelDiaDeSucursal(items, sucursal, dateKey))
}
