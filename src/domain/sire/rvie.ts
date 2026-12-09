/**
 * Archivo plano del RVIE.
 *
 * Campos 1–33: Anexo N.º 3 de la RS 000112-2021/SUNAT, con la redacción
 * vigente del Anexo III de la RS 000138-2023/SUNAT.
 * Los campos 34–40 los completa SUNAT y no van en el archivo del generador.
 * Los campos 41–57 son de libre utilización: el anexo dice que, si no se
 * usan, no se incluye ni el dato ni los palotes. Este export no los usa.
 */

import {
  codigoComprobanteSunat,
  codigoIdentidadSunat,
  MONEDA_SUNAT_PEN,
} from './catalogos.ts'
import type { DesgloseTributario } from './desglose.ts'
import { centimosDeMontoSunat, montoSunatDeCentimos } from './montos.ts'

export interface FilaRvie {
  readonly rucEmisor: string
  readonly razonSocialEmisor: string
  readonly periodo: string
  readonly car: string
  readonly fechaEmision: string
  readonly fechaVencimiento: string
  readonly tipoComprobante: string
  readonly serie: string
  readonly numero: string
  readonly numeroFinal: string
  readonly tipoDocumentoCliente: string
  readonly numeroDocumentoCliente: string
  readonly nombreCliente: string
  readonly exportacionCentimos: number
  readonly baseCentimos: number
  readonly descuentoBaseCentimos: number
  readonly igvCentimos: number
  readonly descuentoIgvCentimos: number
  readonly exoneradoCentimos: number
  readonly inafectoCentimos: number
  readonly iscCentimos: number
  readonly baseIvapCentimos: number
  readonly ivapCentimos: number
  readonly icbperCentimos: number
  readonly otrosTributosCentimos: number
  readonly totalCentimos: number
  readonly moneda: string
  readonly tipoCambio: string
  readonly estado: string | null
}

export interface ComprobanteParaRvie {
  readonly rucEmisor: string
  readonly razonSocialEmisor: string
  readonly periodo: string
  readonly tipo: 'boleta' | 'factura'
  readonly serie: string
  readonly numero: number
  readonly fechaEmision: string
  readonly tipoDocumentoCliente: string | null
  readonly numeroDocumentoCliente: string | null
  readonly nombreCliente: string | null
  readonly eventual: boolean
  readonly desglose: DesgloseTributario
  readonly anulado: boolean
}

const CAMPOS_DEL_GENERADOR = 33
const UMBRAL_BOLETA_SIN_IDENTIDAD_CENTIMOS = 70_000

function monto(texto: string, linea: number, campo: number): number {
  const valor = centimosDeMontoSunat(texto)
  if (valor === null) {
    throw new Error(
      `Línea ${linea}: el campo ${campo} no es un importe («${texto}»).`,
    )
  }
  return valor
}

function celda(campos: readonly string[], indice: number): string {
  return (campos[indice] ?? '').trim()
}

/**
 * Una línea del TXT. Acepta el archivo del generador (33 campos) y la
 * propuesta que además trae los campos referenciales 34–40.
 */
export function parsearLineaRvie(
  linea: string,
  numeroDeLinea: number,
): FilaRvie {
  const campos = linea.split('|')
  if (campos.length < CAMPOS_DEL_GENERADOR) {
    throw new Error(
      `Línea ${numeroDeLinea}: se esperaban al menos ${CAMPOS_DEL_GENERADOR} campos y hay ${campos.length}.`,
    )
  }
  const estado = campos.length >= 35 ? celda(campos, 34) : ''
  return {
    rucEmisor: celda(campos, 0),
    razonSocialEmisor: celda(campos, 1),
    periodo: celda(campos, 2),
    car: celda(campos, 3),
    fechaEmision: celda(campos, 4),
    fechaVencimiento: celda(campos, 5),
    tipoComprobante: celda(campos, 6),
    serie: celda(campos, 7),
    numero: celda(campos, 8),
    numeroFinal: celda(campos, 9),
    tipoDocumentoCliente: celda(campos, 10),
    numeroDocumentoCliente: celda(campos, 11),
    nombreCliente: celda(campos, 12),
    exportacionCentimos: monto(celda(campos, 13), numeroDeLinea, 14),
    baseCentimos: monto(celda(campos, 14), numeroDeLinea, 15),
    descuentoBaseCentimos: monto(celda(campos, 15), numeroDeLinea, 16),
    igvCentimos: monto(celda(campos, 16), numeroDeLinea, 17),
    descuentoIgvCentimos: monto(celda(campos, 17), numeroDeLinea, 18),
    exoneradoCentimos: monto(celda(campos, 18), numeroDeLinea, 19),
    inafectoCentimos: monto(celda(campos, 19), numeroDeLinea, 20),
    iscCentimos: monto(celda(campos, 20), numeroDeLinea, 21),
    baseIvapCentimos: monto(celda(campos, 21), numeroDeLinea, 22),
    ivapCentimos: monto(celda(campos, 22), numeroDeLinea, 23),
    icbperCentimos: monto(celda(campos, 23), numeroDeLinea, 24),
    otrosTributosCentimos: monto(celda(campos, 24), numeroDeLinea, 25),
    totalCentimos: monto(celda(campos, 25), numeroDeLinea, 26),
    moneda: celda(campos, 26),
    tipoCambio: celda(campos, 27),
    estado: estado === '' ? null : estado,
  }
}

export function parsearTextoRvie(texto: string): readonly FilaRvie[] {
  const filas: FilaRvie[] = []
  const lineas = texto.split(/\r?\n/)
  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i] ?? ''
    const limpia = linea.trim()
    if (limpia === '' || limpia.startsWith('#')) continue
    filas.push(parsearLineaRvie(limpia, i + 1))
  }
  return filas
}

function identidadParaElTxt(comprobante: ComprobanteParaRvie): {
  tipo: string
  numero: string
  nombre: string
} {
  const boletaPequena =
    comprobante.tipo === 'boleta' &&
    comprobante.desglose.totalCentimos < UMBRAL_BOLETA_SIN_IDENTIDAD_CENTIMOS
  const sinDocumento =
    comprobante.tipoDocumentoCliente === null ||
    comprobante.tipoDocumentoCliente === 'SIN_DOCUMENTO' ||
    comprobante.numeroDocumentoCliente === '00000000'
  if (boletaPequena && (comprobante.eventual || sinDocumento)) {
    const nombre = comprobante.nombreCliente?.trim() ?? ''
    return {
      tipo: '',
      numero: '',
      nombre: nombre === 'CLIENTE VARIOS' ? '' : nombre,
    }
  }
  const tipo = codigoIdentidadSunat(comprobante.tipoDocumentoCliente ?? '')
  return {
    tipo: tipo ?? '',
    numero: comprobante.numeroDocumentoCliente ?? '',
    nombre: comprobante.nombreCliente ?? '',
  }
}

/** Una línea de 33 campos, separada por «|». El último campo vacío cierra con palote. */
export function lineaRvieDeComprobante(
  comprobante: ComprobanteParaRvie,
): string {
  const cero = comprobante.anulado
  const desglose = comprobante.desglose
  const identidad = identidadParaElTxt(comprobante)
  const campos = [
    comprobante.rucEmisor,
    comprobante.razonSocialEmisor,
    comprobante.periodo,
    '',
    comprobante.fechaEmision,
    '',
    codigoComprobanteSunat(comprobante.tipo),
    comprobante.serie,
    String(comprobante.numero),
    '',
    identidad.tipo,
    identidad.numero,
    identidad.nombre,
    montoSunatDeCentimos(0),
    montoSunatDeCentimos(cero ? 0 : desglose.baseImponibleCentimos),
    montoSunatDeCentimos(0),
    montoSunatDeCentimos(cero ? 0 : desglose.igvCentimos),
    montoSunatDeCentimos(0),
    montoSunatDeCentimos(cero ? 0 : desglose.exoneradoCentimos),
    montoSunatDeCentimos(cero ? 0 : desglose.inafectoCentimos),
    montoSunatDeCentimos(0),
    montoSunatDeCentimos(0),
    montoSunatDeCentimos(0),
    montoSunatDeCentimos(cero ? 0 : desglose.icbperCentimos),
    montoSunatDeCentimos(0),
    montoSunatDeCentimos(cero ? 0 : desglose.totalCentimos),
    MONEDA_SUNAT_PEN,
    '',
    '',
    '',
    '',
    '',
    '',
  ]
  return campos.join('|')
}

/**
 * Nombre de tabla 6 del Anexo 1 (RS 000112-2021): registro de ventas cuando
 * el generador reemplaza o compara la propuesta (código 140400, oportunidad 02).
 */
export function nombreArchivoRvie(ruc: string, periodo: string): string {
  return `LE${ruc}${periodo}0014040002OIM2.TXT`
}
