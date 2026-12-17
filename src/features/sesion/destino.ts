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

/**
 * A dónde entra cada rol cuando la sesión ya está leída.
 * El jefe no tiene mostrador: su pantalla de trabajo es el fichaje.
 */
export function destinoDeRol(
  rol: Rol | null,
): '/fichaje' | '/administracion' | '/' {
  if (rol === 'jefe') return '/fichaje'
  if (rol === 'administrador') return '/administracion'
  return '/'
}

/**
 * Rutas que el jefe sí puede ver. El resto (mostrador, comprobantes,
 * configuración) no es suyo y no debe pintarse.
 */
export function elJefeDebeAbandonarLaRuta(
  rol: Rol | null,
  pathname: string,
): boolean {
  if (rol !== 'jefe') return false
  if (pathname === '/acceso' || esRutaPublicaDeFichar(pathname)) return false // pragma: allowlist secret
  if (pathname === '/fichaje') return false
  if (pathname.startsWith('/administracion')) return false
  return true
}
