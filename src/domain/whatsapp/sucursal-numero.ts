import { esSucursalDeCaja } from '../escaner/sucursal.ts'
import type { SucursalDeCaja } from '../escaner/sucursal.ts'

/**
 * Un `phone_number_id` que no está en la tabla queda sin tienda (`null`).
 * No se inventan números reales: la tabla vive en Firestore.
 */
export function sucursalDePhoneNumberId(
  phoneNumberId: string,
  tabla: ReadonlyMap<string, unknown>,
): SucursalDeCaja | null {
  const valor = tabla.get(phoneNumberId)
  return esSucursalDeCaja(valor) ? valor : null
}

export function cajeroVeFoto(entrada: {
  readonly rol: string | null
  readonly sucursalCajero: SucursalDeCaja | ''
  readonly sucursalFoto: SucursalDeCaja | null
}): boolean {
  if (entrada.rol === 'administrador' || entrada.rol === 'jefe') return true
  if (entrada.rol !== 'cajero') return false // pragma: allowlist secret
  if (entrada.sucursalFoto === null) return false // pragma: allowlist secret
  return entrada.sucursalCajero === entrada.sucursalFoto
}
