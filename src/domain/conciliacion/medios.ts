/**
 * Medios de la venta y del cobro recibido.
 *
 * La venta guarda la billetera o el banco tal como lo eligió el vendedor.
 * El cobro de la APK o del escáner trae el riel concreto (yape, pos, bcp).
 * El cruce compara esas dos familias; no las aplasta a una etiqueta «digital».
 */

export const MEDIOS_DE_VENTA = [
  'efectivo',
  'yape',
  'plin',
  'transferencia',
  'tarjeta',
  'billetera',
  'otro',
] as const

export type MedioDeVenta = (typeof MEDIOS_DE_VENTA)[number]

export const MEDIOS_DIGITALES_DE_VENTA = [
  'yape',
  'plin',
  'transferencia',
  'tarjeta',
] as const

export type MedioDigitalDeVenta = (typeof MEDIOS_DIGITALES_DE_VENTA)[number]

export function esMedioDeVenta(valor: unknown): valor is MedioDeVenta {
  return (
    typeof valor === 'string' &&
    (MEDIOS_DE_VENTA as readonly string[]).includes(valor)
  )
}

export function esMedioDigitalDeVenta(
  valor: unknown,
): valor is MedioDigitalDeVenta {
  return (
    typeof valor === 'string' &&
    (MEDIOS_DIGITALES_DE_VENTA as readonly string[]).includes(valor)
  )
}

const COBROS_POR_MEDIO_DE_VENTA: Record<
  MedioDigitalDeVenta,
  readonly string[]
> = {
  yape: ['yape'],
  plin: ['plin', 'bbva'],
  transferencia: ['bcp', 'nacion', 'interbank', 'bbva', 'lemon', 'transferencia'],
  tarjeta: ['pos', 'tarjeta'],
}

export function cobroCompatibleConVenta(
  medioDeVenta: string,
  medioDeCobro: string,
): boolean {
  if (!esMedioDigitalDeVenta(medioDeVenta)) return false // pragma: allowlist secret
  return COBROS_POR_MEDIO_DE_VENTA[medioDeVenta].includes(medioDeCobro)
}

export function centimosDeSoles(soles: number): number {
  return Math.round(soles * 100)
}
