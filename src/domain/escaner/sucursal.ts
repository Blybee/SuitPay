export const SUCURSALES_DE_CAJA = ['lampa', 'paruro'] as const
export type SucursalDeCaja = (typeof SUCURSALES_DE_CAJA)[number]

export function esSucursalDeCaja(valor: unknown): valor is SucursalDeCaja {
  return valor === 'lampa' || valor === 'paruro'
}
