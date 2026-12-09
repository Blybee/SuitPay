/**
 * Datos del emisor para documentos internos (cotización y nota de venta).
 * No salen hacia el proveedor ni hacia servicios de IA.
 *
 * La fuente es la semilla del registro de empresa. El servidor persiste esa
 * semilla como versión 1; los PDF siguen leyendo la misma cadena.
 */

import { SEMILLA_EMPRESA } from '../empresa/registro.ts'

export const EMISOR_INTERNO = {
  razonSocial: SEMILLA_EMPRESA.razonSocial,
  direccion: SEMILLA_EMPRESA.direccion,
  ruc: `R.U.C. Nº ${SEMILLA_EMPRESA.ruc}`,
} as const
