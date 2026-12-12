/**
 * Cómo se muestra un error del SIRE.
 * El texto largo de operaciones no va en la banda: queda en un detalle.
 */

const FRASE_SECRETO =
  'SIRE aún no está activado para esta cuenta. Pide al administrador de la plataforma que lo active.'

export function presentacionDeError(mensaje: string): {
  corto: string
  detalle: string | null
} {
  if (/SUITPAY_SOL_SIRE|Ley 29733/i.test(mensaje)) {
    return { corto: FRASE_SECRETO, detalle: mensaje }
  }
  return { corto: mensaje, detalle: null }
}

const CONTROL =
  'h-9 rounded-full border bg-papel px-3 text-sm text-tinta transition-[border-color,box-shadow] duration-rapida ease-salida focus-visible:border-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tinta/10'

export function clasesDeControl(error: string | undefined): string {
  const borde = error === undefined ? 'border-borde' : 'border-aviso'
  return `${CONTROL} ${borde}`
}
