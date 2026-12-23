import type { SucursalDeCruce } from './cruce-interno.ts'

/**
 * El cajero queda atado a su sucursal aunque pida otra.
 * Jefe y administrador (esAdmin) pueden pedir una tienda o ver todas.
 */
export function sucursalDeConsultaDePagos(
  actor: { readonly esAdmin: boolean; readonly sucursal: SucursalDeCruce },
  pedida: SucursalDeCruce | undefined,
): SucursalDeCruce | undefined {
  if (!actor.esAdmin) return actor.sucursal
  return pedida
}
