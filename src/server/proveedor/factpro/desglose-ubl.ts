/**
 * Desglose tributario leído del XML UBL que devuelve el emisor.
 *
 * La respuesta JSON de la API v3 no trae base, IGV, exonerado, inafecto ni
 * ICBPER (docs.factpro.la, «Estructura para generar facturas»: data trae
 * number, filename, external_id, hash y qr; links.xml es el XML firmado).
 * Los importes se leen del XML, no se recalculan dividiendo entre 1.18.
 *
 * Se ignoran los TaxTotal de cada línea: el UBL los repite dentro de
 * InvoiceLine y sumarlos duplicaría el impuesto.
 */

import type { DesgloseTributario } from '../../../domain/sire/desglose.ts'
import { centimosDeMontoSunat } from '../../../domain/sire/montos.ts'

function sinLineas(xml: string): string {
  return xml.replace(
    /<(?:\w+:)?InvoiceLine\b[\s\S]*?<\/(?:\w+:)?InvoiceLine>/g,
    '',
  )
}

function bloques(xml: string, etiqueta: string): readonly string[] {
  const expresion = new RegExp(
    `<(?:\\w+:)?${etiqueta}\\b[^>]*>[\\s\\S]*?<\\/(?:\\w+:)?${etiqueta}>`,
    'g',
  )
  return xml.match(expresion) ?? []
}

function textoDe(bloque: string, etiqueta: string): string {
  const expresion = new RegExp(
    `<(?:\\w+:)?${etiqueta}\\b[^>]*>([^<]*)<\\/(?:\\w+:)?${etiqueta}>`,
  )
  return expresion.exec(bloque)?.[1]?.trim() ?? ''
}

function centimos(texto: string): number | null {
  if (texto === '') return null
  return centimosDeMontoSunat(texto)
}

export function desgloseDesdeUbl(xml: string): DesgloseTributario | null {
  const cabecera = sinLineas(xml)
  let base = 0
  let igv = 0
  let exonerado = 0
  let inafecto = 0
  let icbper = 0
  let encontro = false // pragma: allowlist secret

  for (const subtotal of bloques(cabecera, 'TaxSubtotal')) {
    const esquema = bloques(subtotal, 'TaxScheme')[0] ?? ''
    const codigo = textoDe(esquema, 'ID')
    const gravable = centimos(textoDe(subtotal, 'TaxableAmount'))
    const impuesto = centimos(textoDe(subtotal, 'TaxAmount'))
    if (codigo === '1000' && gravable !== null && impuesto !== null) {
      base += gravable
      igv += impuesto
      encontro = true
    } else if (codigo === '9997' && gravable !== null) {
      exonerado += gravable
      encontro = true
    } else if (codigo === '9998' && gravable !== null) {
      inafecto += gravable
      encontro = true
    } else if (codigo === '7152' && impuesto !== null) {
      icbper += impuesto
      encontro = true
    }
  }

  if (!encontro) return null

  const totales = bloques(cabecera, 'LegalMonetaryTotal')[0] ?? ''
  const pagadero = centimos(textoDe(totales, 'PayableAmount'))
  const total = pagadero ?? base + igv + exonerado + inafecto + icbper
  return {
    baseImponibleCentimos: base,
    igvCentimos: igv,
    exoneradoCentimos: exonerado,
    inafectoCentimos: inafecto,
    icbperCentimos: icbper,
    totalCentimos: total,
  }
}
