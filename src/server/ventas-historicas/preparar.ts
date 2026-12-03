import { createHash } from 'node:crypto'
import { extraerPaginas } from '../../domain/padron/extraer-pdf.ts'
import {
  bytesDeDocumento,
  documentoDeMes,
} from '../../domain/ventas-historicas/documento.ts'
import { interpretarVentasHistoricas } from '../../domain/ventas-historicas/parsear.ts'
import type { InformeDeVentasHistoricas } from '../../domain/ventas-historicas/tipos.ts'
import { fallar } from '../errores.ts'

let cache: { hash: string; informe: InformeDeVentasHistoricas } | null = null

export async function informeDesdePdf(
  bytes: Uint8Array,
): Promise<InformeDeVentasHistoricas> {
  if (bytes.byteLength === 0 || bytes.byteLength > 24_000_000) {
    fallar('archivo_no_interpretable')
  }
  const hash = createHash('sha256').update(bytes).digest('hex')
  if (cache?.hash === hash) return cache.informe
  try {
    const paginas = await extraerPaginas(bytes)
    const informe = interpretarVentasHistoricas(paginas)
    cache = { hash, informe }
    return informe
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'pdf_ilegible' || error.message === 'pdf_sin_columnas')
    ) {
      fallar('archivo_no_interpretable')
    }
    throw error
  }
}

export interface VistaDeCuadre {
  readonly cuadra: boolean
  readonly filas: number
  readonly filasSinLocal: number
  readonly diferencias: InformeDeVentasHistoricas['diferencias']
  readonly impreso: InformeDeVentasHistoricas['impreso']
  readonly calculado: InformeDeVentasHistoricas['calculado']
  readonly sumaMeses: InformeDeVentasHistoricas['sumaMeses']
  readonly localDelArchivo: InformeDeVentasHistoricas['localDelArchivo']
  readonly meses: readonly {
    readonly id: string
    readonly local: string
    readonly periodo: string
    readonly filas: number
    readonly bytes: number
    readonly totalNacional: number
    readonly totalExtranjera: number
  }[]
  readonly bytesMesMasGrande: number
  readonly idMesMasGrande: string | null
}

export function vistaDeCuadre(
  informe: InformeDeVentasHistoricas,
): VistaDeCuadre {
  const meses = informe.meses.map((mes) => {
    const bytes = bytesDeDocumento(documentoDeMes(mes))
    return {
      id: mes.id,
      local: mes.local,
      periodo: mes.periodo,
      filas: mes.comprobantes.length,
      bytes,
      totalNacional: mes.totales.general.nacional.total,
      totalExtranjera: mes.totales.general.extranjera.total,
    }
  })
  const mayor = meses.reduce<(typeof meses)[number] | null>(
    (mejor, mes) => (mejor === null || mes.bytes > mejor.bytes ? mes : mejor),
    null,
  )
  return {
    cuadra: informe.cuadra,
    filas: informe.comprobantes.length,
    filasSinLocal: informe.filasSinLocal,
    diferencias: informe.diferencias,
    impreso: informe.impreso,
    calculado: informe.calculado,
    sumaMeses: informe.sumaMeses,
    localDelArchivo: informe.localDelArchivo,
    meses,
    bytesMesMasGrande: mayor?.bytes ?? 0,
    idMesMasGrande: mayor?.id ?? null,
  }
}
