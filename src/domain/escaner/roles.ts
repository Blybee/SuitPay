export type RolDeEscaner = 'cajero' | 'administrador' | 'jefe'

export const ROLES_DE_ESCANER: readonly RolDeEscaner[] = [
  'cajero',
  'administrador',
  'jefe',
]

export function puedeUsarEscaner(rol: string | null): boolean {
  return rol === 'cajero' || rol === 'administrador' || rol === 'jefe'
}

export function puedeBorrarCobro(rol: string | null): boolean {
  return rol === 'cajero' || rol === 'administrador'
}

/**
 * El cajero solo consulta su sucursal. Sin ficha todavía, no hay consulta:
 * un `undefined` abriría daily_payments de ambas cajas.
 */
export function sucursalDeConsultaDelMonitor(entrada: {
  readonly rol: string | null
  readonly sucursal: 'lampa' | 'paruro' | ''
}):
  | { readonly listo: false } // pragma: allowlist secret
  | { readonly listo: true; readonly sucursal?: 'lampa' | 'paruro' } {
  if (entrada.rol === 'cajero') {
    if (entrada.sucursal !== 'lampa' && entrada.sucursal !== 'paruro') {
      return { listo: false } // pragma: allowlist secret
    }
    return { listo: true, sucursal: entrada.sucursal }
  }
  if (entrada.sucursal === 'lampa' || entrada.sucursal === 'paruro') {
    return { listo: true, sucursal: entrada.sucursal }
  }
  return { listo: true }
}
