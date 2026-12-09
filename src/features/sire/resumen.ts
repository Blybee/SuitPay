/**
 * Textos y recuentos del panel SIRE.
 * El contador de la fila mira comprobantes con chip, no avisos sueltos:
 * «falta en SUNAT» no tiene fila en la propuesta.
 */

import { claveComprobante } from './busqueda.ts'

export function fraseComprobantes(cantidad: number): string {
  if (cantidad === 1) return '1 comprobante'
  return `${cantidad} comprobantes`
}

export function fraseConDiferencias(cantidad: number): string {
  if (cantidad === 1) return '1 con diferencia'
  return `${cantidad} con diferencias`
}

export function fraseFaltanEnSunat(cantidad: number): string {
  if (cantidad === 1) return 'y 1 que falta en SUNAT'
  return `y ${cantidad} que faltan en SUNAT`
}

function faltanSinConjuncion(cantidad: number): string {
  if (cantidad === 1) return '1 que falta en SUNAT'
  return `${cantidad} que faltan en SUNAT`
}

/**
 * La misma cuenta que el filtro del libro.
 * Con los dos tipos lleva «y»; con uno solo, no.
 */
export function cierreDeCruce(
  filas: readonly { serie: string; numero: string }[],
  avisos: readonly { serie: string; numero: string; codigo: string }[],
): string {
  const cuentas = contarDiferencias(filas, avisos)
  if (cuentas.conChip === 0 && cuentas.faltanEnSunat === 0) {
    return 'Sin diferencias.'
  }
  if (cuentas.conChip > 0 && cuentas.faltanEnSunat > 0) {
    return `${fraseConDiferencias(cuentas.conChip)} ${fraseFaltanEnSunat(cuentas.faltanEnSunat)}.`
  }
  if (cuentas.conChip > 0) return `${fraseConDiferencias(cuentas.conChip)}.`
  return `${faltanSinConjuncion(cuentas.faltanEnSunat)}.`
}

export function fraseDeLaPestana(
  avisos: readonly { serie: string; numero: string }[],
): string {
  if (avisos.length === 0) return 'Sin diferencias'
  const comprobantes = new Set(
    avisos.map((aviso) => claveComprobante(aviso.serie, aviso.numero)),
  ).size
  const diferencias =
    avisos.length === 1 ? '1 diferencia' : `${avisos.length} diferencias`
  return `${diferencias} en ${fraseComprobantes(comprobantes)}`
}

export function fechaLima(iso: string | null): string {
  if (iso === null || iso === '') return ''
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return ''
  return new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Lima',
  })
    .format(fecha)
    .replaceAll('a. m.', 'a.\u00a0m.')
    .replaceAll('p. m.', 'p.\u00a0m.')
}

export function contarDiferencias(
  filas: readonly { serie: string; numero: string }[],
  avisos: readonly { serie: string; numero: string; codigo: string }[],
): { conChip: number; faltanEnSunat: number } {
  const enPropuesta = new Set(
    filas.map((fila) => claveComprobante(fila.serie, fila.numero)),
  )
  let conChip = 0
  for (const fila of filas) {
    const id = claveComprobante(fila.serie, fila.numero)
    const tiene = avisos.some(
      (aviso) => claveComprobante(aviso.serie, aviso.numero) === id,
    )
    if (tiene) conChip += 1
  }
  const faltan = new Set<string>()
  for (const aviso of avisos) {
    if (aviso.codigo !== 'solo_suitpay') continue
    const id = claveComprobante(aviso.serie, aviso.numero)
    if (!enPropuesta.has(id)) faltan.add(id)
  }
  return { conChip, faltanEnSunat: faltan.size }
}
