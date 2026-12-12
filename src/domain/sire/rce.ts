/**
 * Propuesta del RCE leída como archivo plano.
 *
 * Posiciones de los campos 1–25: Anexo 11 de la RS 000040-2022/SUNAT
 * (estructura para comparar o reemplazar la propuesta). La base y el IGV
 * que se cruzan son la suma de las tres destinaciones (DG, DGNG y DNG),
 * que el propio anexo define como el total del comprobante.
 *
 * No se contrastó un ZIP descargado de la API. Si SUNAT insertara columnas
 * antes del campo 25, estas posiciones dejarían de valer.
 */

import { centimosDeMontoSunat } from './montos.ts'

export interface FilaRce {
  readonly rucEmisor: string
  readonly periodo: string
  readonly fechaEmision: string
  readonly tipoComprobante: string
  readonly serie: string
  readonly numero: string
  readonly tipoDocumentoProveedor: string
  readonly numeroDocumentoProveedor: string
  readonly nombreProveedor: string
  readonly baseCentimos: number
  readonly igvCentimos: number
  readonly icbperCentimos: number
  readonly totalCentimos: number
  readonly moneda: string
}

function celda(campos: readonly string[], indice: number): string {
  return (campos[indice] ?? '').trim()
}

function monto(texto: string, linea: number, campo: number): number {
  const valor = centimosDeMontoSunat(texto)
  if (valor === null) {
    throw new Error(
      `Línea ${linea}: el campo ${campo} no es un importe («${texto}»).`,
    )
  }
  return valor
}

export function parsearLineaRce(linea: string, numeroDeLinea: number): FilaRce {
  const campos = linea.split('|')
  if (campos.length < 25) {
    throw new Error(
      `Línea ${numeroDeLinea}: se esperaban al menos 25 campos y hay ${campos.length}.`,
    )
  }
  const base =
    monto(celda(campos, 14), numeroDeLinea, 15) +
    monto(celda(campos, 16), numeroDeLinea, 17) +
    monto(celda(campos, 18), numeroDeLinea, 19)
  const igv =
    monto(celda(campos, 15), numeroDeLinea, 16) +
    monto(celda(campos, 17), numeroDeLinea, 18) +
    monto(celda(campos, 19), numeroDeLinea, 20)
  return {
    rucEmisor: celda(campos, 0),
    periodo: celda(campos, 2),
    fechaEmision: celda(campos, 4),
    tipoComprobante: celda(campos, 6),
    serie: celda(campos, 7),
    numero: celda(campos, 9),
    tipoDocumentoProveedor: celda(campos, 11),
    numeroDocumentoProveedor: celda(campos, 12),
    nombreProveedor: celda(campos, 13),
    baseCentimos: base,
    igvCentimos: igv,
    icbperCentimos: monto(celda(campos, 22), numeroDeLinea, 23),
    totalCentimos: monto(celda(campos, 24), numeroDeLinea, 25),
    moneda: celda(campos, 25),
  }
}

export function parsearTextoRce(texto: string): readonly FilaRce[] {
  const { filas, rechazadas } = clasificarTextoRce(texto)
  if (rechazadas.length > 0) {
    throw new Error(rechazadas[0]?.motivo ?? 'línea no interpretable')
  }
  return filas
}

export interface LineaRechazada {
  readonly linea: number
  readonly motivo: string
}

/** Conserva las filas válidas y anota las que no se pueden leer. */
export function clasificarTextoRce(texto: string): {
  filas: FilaRce[]
  rechazadas: LineaRechazada[]
} {
  const filas: FilaRce[] = []
  const rechazadas: LineaRechazada[] = []
  const lineas = texto.split(/\r?\n/)
  for (let i = 0; i < lineas.length; i++) {
    const limpia = (lineas[i] ?? '').trim()
    if (limpia === '' || limpia.startsWith('#')) continue
    try {
      filas.push(parsearLineaRce(limpia, i + 1))
    } catch (error) {
      rechazadas.push({
        linea: i + 1,
        motivo:
          error instanceof Error ? error.message : 'línea no interpretable',
      })
    }
  }
  return { filas, rechazadas }
}
