import type { Local } from '../locales/mapa.ts'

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
      cada.local === 'lampa' ? lampa : cada.local === 'paruro' ? paruro : sinLocal
    sumar(destino, cada.tipoDocumento, cada.total)
  }
  return {
    lampa,
    paruro,
    sinLocal,
    totalAmbosCentimos: lampa.total + paruro.total,
  }
}
