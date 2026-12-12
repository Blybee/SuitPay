/**
 * Catálogos oficiales de SUNAT usados por el RVIE y el RCE.
 *
 * Viven aparte del mapeo hacia el proveedor de emisión: ese mapeo usa otra
 * numeración y no puede filtrarse aquí (principio III).
 *
 * Tabla 1 y tabla 2: Anexo N.º 1 de la RS 000112-2021/SUNAT.
 * Tipos 01, 03 y 07: tabla 3 del mismo anexo (factura, boleta, nota de crédito).
 */

export const TIPO_COMPROBANTE_SUNAT = {
  factura: '01',
  boleta: '03',
  notaCredito: '07',
} as const

export type CodigoTipoComprobanteSunat =
  (typeof TIPO_COMPROBANTE_SUNAT)[keyof typeof TIPO_COMPROBANTE_SUNAT]

/** Tabla 1. El 0 es «sin documento», no un DNI. */
export const TIPO_IDENTIDAD_SUNAT = {
  sinDocumento: '0',
  dni: '1',
  carnetExtranjeria: '4',
  ruc: '6',
  pasaporte: '7',
} as const

export type CodigoIdentidadSunat =
  (typeof TIPO_IDENTIDAD_SUNAT)[keyof typeof TIPO_IDENTIDAD_SUNAT]

/** Tabla 2. El mostrador opera en soles. */
export const MONEDA_SUNAT_PEN = 'PEN'

const IDENTIDAD_POR_TIPO_SUITPAY: Record<string, CodigoIdentidadSunat> = {
  SIN_DOCUMENTO: TIPO_IDENTIDAD_SUNAT.sinDocumento,
  DNI: TIPO_IDENTIDAD_SUNAT.dni,
  CE: TIPO_IDENTIDAD_SUNAT.carnetExtranjeria,
  RUC: TIPO_IDENTIDAD_SUNAT.ruc,
  PAS: TIPO_IDENTIDAD_SUNAT.pasaporte,
  PASAPORTE: TIPO_IDENTIDAD_SUNAT.pasaporte,
}

export function codigoIdentidadSunat(
  tipoSuitPay: string,
): CodigoIdentidadSunat | null {
  return IDENTIDAD_POR_TIPO_SUITPAY[tipoSuitPay] ?? null
}

export function codigoComprobanteSunat(
  tipo: 'boleta' | 'factura',
): CodigoTipoComprobanteSunat {
  return tipo === 'factura'
    ? TIPO_COMPROBANTE_SUNAT.factura
    : TIPO_COMPROBANTE_SUNAT.boleta
}
