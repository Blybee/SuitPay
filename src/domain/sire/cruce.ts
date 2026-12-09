/**
 * Cruce de una propuesta SUNAT contra lo que SuitPay tiene del mismo periodo.
 *
 * SuitPay no declara ni sube el registro. Cada diferencia es un aviso que
 * dice qué no cuadra.
 */

import { solesDeCentimos } from './montos.ts'
import type { FilaRce } from './rce.ts'
import type { FilaRvie } from './rvie.ts'

export type LibroSire = 'rvie' | 'rce'

export interface ComprobanteLocal {
  readonly tipoComprobante: string
  readonly serie: string
  readonly numero: string
  readonly fecha: string
  readonly documento: string
  readonly baseCentimos: number | null
  readonly igvCentimos: number | null
  readonly totalCentimos: number
  readonly anulado: boolean
}

export interface ProveedorLocal {
  readonly numeroDocumento: string
  readonly razonSocial: string
  readonly tipoDocumento: string
}

export interface AvisoDeCruce {
  readonly libro: LibroSire
  readonly periodo: string
  readonly tipoComprobante: string
  readonly serie: string
  readonly numero: string
  readonly codigo:
    | 'solo_sunat'
    | 'solo_suitpay'
    | 'fecha'
    | 'documento'
    | 'base'
    | 'igv'
    | 'total'
    | 'estado'
    | 'proveedor_ausente'
    | 'razon_social'
    | 'tipo_documento'
  readonly texto: string
}

function clave(tipo: string, serie: string, numero: string): string {
  const n = numero.replace(/^0+(?=\d)/, '')
  return `${tipo}|${serie.trim().toUpperCase()}|${n}`
}

function fechaIso(fechaSunat: string): string | null {
  const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fechaSunat.trim())
  if (partes === null) return null
  return `${partes[3]}-${partes[2]}-${partes[1]}`
}

function estadoSunatAnulado(
  estado: string | null,
  totalCentimos: number,
): boolean | null {
  if (estado === null || estado.trim() === '') {
    return totalCentimos === 0 ? null : false // pragma: allowlist secret
  }
  const texto = estado.trim().toLowerCase()
  if (texto.includes('baja') || texto.includes('anul')) return true
  if (texto.includes('activo') || texto.includes('acept')) return false // pragma: allowlist secret
  return null
}

export function cruzarRvie(opciones: {
  readonly periodo: string
  readonly propuesta: readonly FilaRvie[]
  readonly locales: readonly ComprobanteLocal[]
}): readonly AvisoDeCruce[] {
  const avisos: AvisoDeCruce[] = []
  const locales = new Map<string, ComprobanteLocal>()
  for (const local of opciones.locales) {
    locales.set(clave(local.tipoComprobante, local.serie, local.numero), local)
  }
  const vistos = new Set<string>()

  for (const fila of opciones.propuesta) {
    if (fila.tipoComprobante !== '01' && fila.tipoComprobante !== '03') continue
    const id = clave(fila.tipoComprobante, fila.serie, fila.numero)
    vistos.add(id)
    const local = locales.get(id)
    if (local === undefined) {
      avisos.push({
        libro: 'rvie',
        periodo: opciones.periodo,
        tipoComprobante: fila.tipoComprobante,
        serie: fila.serie,
        numero: fila.numero,
        codigo: 'solo_sunat',
        texto: `${fila.serie}-${fila.numero} está en SUNAT y no en SuitPay.`,
      })
      continue
    }
    const fecha = fechaIso(fila.fechaEmision)
    if (fecha !== null && fecha !== local.fecha) {
      avisos.push({
        libro: 'rvie',
        periodo: opciones.periodo,
        tipoComprobante: fila.tipoComprobante,
        serie: fila.serie,
        numero: fila.numero,
        codigo: 'fecha',
        texto: `Fecha distinta: SUNAT ${fila.fechaEmision}, SuitPay ${local.fecha}.`,
      })
    }
    if (
      fila.numeroDocumentoCliente !== '' &&
      local.documento !== '' &&
      fila.numeroDocumentoCliente !== local.documento
    ) {
      avisos.push({
        libro: 'rvie',
        periodo: opciones.periodo,
        tipoComprobante: fila.tipoComprobante,
        serie: fila.serie,
        numero: fila.numero,
        codigo: 'documento',
        texto: `Documento del cliente distinto: SUNAT ${fila.numeroDocumentoCliente}, SuitPay ${local.documento}.`,
      })
    }
    if (local.baseCentimos === null || local.igvCentimos === null) {
      avisos.push({
        libro: 'rvie',
        periodo: opciones.periodo,
        tipoComprobante: fila.tipoComprobante,
        serie: fila.serie,
        numero: fila.numero,
        codigo: 'base',
        texto: `SuitPay no tiene el desglose del emisor. SUNAT informa base ${solesDeCentimos(fila.baseCentimos)} e IGV ${solesDeCentimos(fila.igvCentimos)}.`,
      })
    } else {
      if (fila.baseCentimos !== local.baseCentimos) {
        avisos.push({
          libro: 'rvie',
          periodo: opciones.periodo,
          tipoComprobante: fila.tipoComprobante,
          serie: fila.serie,
          numero: fila.numero,
          codigo: 'base',
          texto: `Base imponible distinta: SUNAT ${solesDeCentimos(fila.baseCentimos)}, SuitPay ${solesDeCentimos(local.baseCentimos)}.`,
        })
      }
      if (fila.igvCentimos !== local.igvCentimos) {
        avisos.push({
          libro: 'rvie',
          periodo: opciones.periodo,
          tipoComprobante: fila.tipoComprobante,
          serie: fila.serie,
          numero: fila.numero,
          codigo: 'igv',
          texto: `IGV distinto: SUNAT ${solesDeCentimos(fila.igvCentimos)}, SuitPay ${solesDeCentimos(local.igvCentimos)}.`,
        })
      }
    }
    if (fila.totalCentimos !== local.totalCentimos) {
      avisos.push({
        libro: 'rvie',
        periodo: opciones.periodo,
        tipoComprobante: fila.tipoComprobante,
        serie: fila.serie,
        numero: fila.numero,
        codigo: 'total',
        texto: `Total distinto: SUNAT ${solesDeCentimos(fila.totalCentimos)}, SuitPay ${solesDeCentimos(local.totalCentimos)}.`,
      })
    }
    const sunatAnulado = estadoSunatAnulado(fila.estado, fila.totalCentimos)
    if (sunatAnulado !== null && sunatAnulado !== local.anulado) {
      avisos.push({
        libro: 'rvie',
        periodo: opciones.periodo,
        tipoComprobante: fila.tipoComprobante,
        serie: fila.serie,
        numero: fila.numero,
        codigo: 'estado',
        texto: sunatAnulado
          ? 'SUNAT lo muestra de baja y SuitPay no lo tiene anulado.'
          : 'SuitPay lo tiene anulado y SUNAT no lo muestra de baja.',
      })
    }
  }

  for (const local of opciones.locales) {
    const id = clave(local.tipoComprobante, local.serie, local.numero)
    if (vistos.has(id)) continue
    avisos.push({
      libro: 'rvie',
      periodo: opciones.periodo,
      tipoComprobante: local.tipoComprobante,
      serie: local.serie,
      numero: local.numero,
      codigo: 'solo_suitpay',
      texto: `${local.serie}-${local.numero} está en SuitPay y no en la propuesta de SUNAT.`,
    })
  }

  return avisos
}

export function cruzarRce(opciones: {
  readonly periodo: string
  readonly propuesta: readonly FilaRce[]
  readonly proveedores: readonly ProveedorLocal[]
}): readonly AvisoDeCruce[] {
  const porDocumento = new Map(
    opciones.proveedores.map((proveedor) => [
      proveedor.numeroDocumento,
      proveedor,
    ]),
  )
  const avisos: AvisoDeCruce[] = []
  for (const fila of opciones.propuesta) {
    if (fila.tipoComprobante !== '01' && fila.tipoComprobante !== '03') continue
    avisos.push({
      libro: 'rce',
      periodo: opciones.periodo,
      tipoComprobante: fila.tipoComprobante,
      serie: fila.serie,
      numero: fila.numero,
      codigo: 'solo_sunat',
      texto: `${fila.serie}-${fila.numero} está en SUNAT y no en SuitPay. SuitPay no registra la factura del proveedor, así que no hay base (${solesDeCentimos(fila.baseCentimos)}), IGV (${solesDeCentimos(fila.igvCentimos)}) ni total (${solesDeCentimos(fila.totalCentimos)}) local para contrastar.`,
    })
    const proveedor = porDocumento.get(fila.numeroDocumentoProveedor)
    if (proveedor === undefined) {
      avisos.push({
        libro: 'rce',
        periodo: opciones.periodo,
        tipoComprobante: fila.tipoComprobante,
        serie: fila.serie,
        numero: fila.numero,
        codigo: 'proveedor_ausente',
        texto: `El proveedor ${fila.numeroDocumentoProveedor} (${fila.nombreProveedor}) está en SUNAT y no en el registro de proveedores.`,
      })
      continue
    }
    if (
      proveedor.razonSocial.trim().toUpperCase() !==
      fila.nombreProveedor.trim().toUpperCase()
    ) {
      avisos.push({
        libro: 'rce',
        periodo: opciones.periodo,
        tipoComprobante: fila.tipoComprobante,
        serie: fila.serie,
        numero: fila.numero,
        codigo: 'razon_social',
        texto: `Razón social distinta: SUNAT ${fila.nombreProveedor}, SuitPay ${proveedor.razonSocial}.`,
      })
    }
    if (
      fila.tipoDocumentoProveedor !== '' &&
      proveedor.tipoDocumento !== fila.tipoDocumentoProveedor
    ) {
      avisos.push({
        libro: 'rce',
        periodo: opciones.periodo,
        tipoComprobante: fila.tipoComprobante,
        serie: fila.serie,
        numero: fila.numero,
        codigo: 'tipo_documento',
        texto: `Tipo de documento del proveedor distinto: SUNAT ${fila.tipoDocumentoProveedor}, SuitPay ${proveedor.tipoDocumento}.`,
      })
    }
  }
  return avisos
}
