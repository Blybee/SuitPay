export const ESTADOS_DE_FOTO_WHATSAPP = [
  'sin_revisar',
  'es_pago',
  'no_es_pago',
] as const

export type EstadoDeFotoWhatsApp = (typeof ESTADOS_DE_FOTO_WHATSAPP)[number]

export function esEstadoDeFotoWhatsApp(
  valor: unknown,
): valor is EstadoDeFotoWhatsApp {
  return (
    valor === 'sin_revisar' || valor === 'es_pago' || valor === 'no_es_pago'
  )
}

export const RESULTADOS_DE_LOTE = [
  'registrada',
  'en_duda',
  'error',
  'omitida',
] as const

export type ResultadoDeLoteWhatsApp = (typeof RESULTADOS_DE_LOTE)[number]

export function fotoEntraAlLote(entrada: {
  readonly estado: unknown
  readonly procesada: unknown
  readonly quitada?: unknown
}): boolean {
  return (
    entrada.estado === 'es_pago' &&
    entrada.procesada !== true &&
    entrada.quitada !== true
  )
}
