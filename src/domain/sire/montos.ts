/**
 * Importes del archivo plano SUNAT, en céntimos.
 *
 * El anexo pide hasta 12 enteros y 2 decimales, sin separador de miles.
 * No se usa coma flotante: `118.10` tiene que ser 11810 y no 11809.
 */

export function centimosDeMontoSunat(texto: string): number | null {
  const limpio = texto.trim().replace(/,/g, '')
  if (limpio === '') return 0
  const negativo = limpio.startsWith('-')
  const cuerpo = negativo ? limpio.slice(1).trim() : limpio
  const partes = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cuerpo)
  if (partes === null) return null
  const enteros = Number(partes[1])
  const decimales = (partes[2] ?? '').padEnd(2, '0')
  const centimos = enteros * 100 + Number(decimales)
  return negativo ? -centimos : centimos
}

export function montoSunatDeCentimos(centimos: number): string {
  const negativo = centimos < 0
  const absoluto = Math.abs(centimos)
  const enteros = Math.trunc(absoluto / 100)
  const decimales = String(absoluto % 100).padStart(2, '0')
  return `${negativo ? '-' : ''}${enteros}.${decimales}`
}

/** Lo que ve el contador en un aviso. Dos decimales, sin depender del locale. */
export function solesDeCentimos(centimos: number): string {
  return `S/ ${montoSunatDeCentimos(centimos)}`
}

/**
 * Importe de pantalla: separador de miles y espacio irrompible tras «S/».
 * Misma aritmética entera que el archivo; no pasa por coma flotante.
 */
export function solesEnPantalla(centimos: number): string {
  const negativo = centimos < 0
  const absoluto = Math.abs(centimos)
  const enteros = Math.trunc(absoluto / 100)
  const decimales = String(absoluto % 100).padStart(2, '0')
  const grupos = String(enteros).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${negativo ? '-' : ''}S/\u00a0${grupos}.${decimales}`
}
