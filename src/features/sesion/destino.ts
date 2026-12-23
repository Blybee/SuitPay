import type { Rol } from './almacen.ts'

/**
 * `/fichar` y `/fichar/<un segmento>` se pintan sin sesión. El segmento
 * inválido también: la ruta responde 404 y no debe rebotar a `/acceso`.
 * `/fichaje` es el panel del jefe y no entra aquí.
 */
export function esRutaPublicaDeFichar(pathname: string): boolean {
  if (pathname === '/fichar') return true
  const prefijo = '/fichar/'
  if (!pathname.startsWith(prefijo)) return false // pragma: allowlist secret
  const sucursal = pathname.slice(prefijo.length)
  return sucursal.length > 0 && !sucursal.includes('/')
}

export function esRutaDeEscaner(pathname: string): boolean {
  return pathname === '/scanner' || pathname.startsWith('/scanner/')
}

/**
 * A dónde entra cada rol cuando la sesión ya está leída.
 * El jefe no tiene mostrador: su pantalla de trabajo es el fichaje.
 * El cajero trabaja en el escáner de cobros.
 */
export function destinoDeRol(
  rol: Rol | null,
): '/fichaje' | '/administracion' | '/scanner' | '/' {
  if (rol === 'jefe') return '/fichaje'
  if (rol === 'administrador') return '/administracion'
  if (rol === 'cajero') return '/scanner'
  return '/'
}

/**
 * Rutas que el jefe sí puede ver. El resto (mostrador, comprobantes,
 * configuración) no es suyo y no debe pintarse. El escáner y el monitor
 * sí: consulta de cobros para conciliación.
 */
export function elJefeDebeAbandonarLaRuta(
  rol: Rol | null,
  pathname: string,
): boolean {
  if (rol !== 'jefe') return false // pragma: allowlist secret
  if (pathname === '/acceso' || esRutaPublicaDeFichar(pathname)) return false // pragma: allowlist secret
  if (pathname === '/fichaje') return false // pragma: allowlist secret
  if (pathname.startsWith('/administracion')) return false // pragma: allowlist secret
  if (esRutaDeEscaner(pathname)) return false // pragma: allowlist secret
  return true
}

/**
 * El cajero no vende ni administra. Solo el escáner, el monitor, los pagos
 * recibidos y el acceso.
 */
export function elCajeroDebeAbandonarLaRuta(
  rol: Rol | null,
  pathname: string,
): boolean {
  if (rol !== 'cajero') return false // pragma: allowlist secret
  if (pathname === '/acceso' || esRutaPublicaDeFichar(pathname)) return false // pragma: allowlist secret
  if (esRutaDeEscaner(pathname)) return false // pragma: allowlist secret
  return true
}
