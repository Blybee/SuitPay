/**
 * Semilla del registro de empresa.
 *
 * Hoy los PDF internos leen estos mismos datos a través de `EMISOR_INTERNO`.
 * El servidor guarda una copia versionada en Firestore la primera vez que
 * SIRE la necesita. El RUC de las credenciales SOL sale de esa copia, no de
 * un campo que escriba el administrador en el formulario.
 */

export interface SemillaDeEmpresa {
  readonly ruc: string
  readonly razonSocial: string
  readonly direccion: string
}

export const SEMILLA_EMPRESA: SemillaDeEmpresa = {
  ruc: '20535643998',
  razonSocial: 'Distribuidora Salomon Pacifico S.A.C.',
  direccion: 'Jr. Lampa 1062 | Jr. Paruro 1132 - INT. 142 - Lima',
}

export function rucDeOnceDigitos(valor: string): string | null {
  const digitos = valor.replace(/\D/g, '')
  return digitos.length === 11 ? digitos : null
}
