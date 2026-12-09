/**
 * Una propuesta por periodo. Reimportar reemplaza el documento (una escritura).
 */

import type { Firestore } from 'firebase-admin/firestore'
import type { FilaRce } from '../../domain/sire/rce.ts'
import type { FilaRvie } from '../../domain/sire/rvie.ts'
import { fallar } from '../errores.ts'
import { COLECCIONES, bd } from '../firebase/admin.ts'

const TOPE_FILAS = 2000
const TOPE_BYTES = 900_000

export interface PropuestaGuardada<T> {
  readonly periodo: string
  readonly origen: 'api' | 'archivo'
  readonly importadoEn: string
  readonly importadoPor: string
  readonly filas: readonly T[]
  readonly ticket: string | null
  readonly pendiente: boolean
}

export async function guardarPropuestaRvie(
  propuesta: PropuestaGuardada<FilaRvie>,
  base: Firestore = bd(),
): Promise<void> {
  await guardar(COLECCIONES.sireRvie, propuesta, base)
}

export async function guardarPropuestaRce(
  propuesta: PropuestaGuardada<FilaRce>,
  base: Firestore = bd(),
): Promise<void> {
  await guardar(COLECCIONES.sireRce, propuesta, base)
}

export async function leerPropuestaRvie(
  periodo: string,
  base: Firestore = bd(),
): Promise<PropuestaGuardada<FilaRvie> | null> {
  return leer(COLECCIONES.sireRvie, periodo, base)
}

export async function leerPropuestaRce(
  periodo: string,
  base: Firestore = bd(),
): Promise<PropuestaGuardada<FilaRce> | null> {
  return leer(COLECCIONES.sireRce, periodo, base)
}

async function guardar<T>(
  coleccion: string,
  propuesta: PropuestaGuardada<T>,
  base: Firestore,
): Promise<void> {
  if (propuesta.filas.length > TOPE_FILAS) fallar('propuesta_no_cabe')
  const serializada = JSON.stringify(propuesta)
  if (serializada.length > TOPE_BYTES) fallar('propuesta_no_cabe')
  await base
    .collection(coleccion)
    .doc(propuesta.periodo)
    .set(JSON.parse(serializada))
}

async function leer<T>(
  coleccion: string,
  periodo: string,
  base: Firestore,
): Promise<PropuestaGuardada<T> | null> {
  const snap = await base.collection(coleccion).doc(periodo).get()
  if (!snap.exists) return null
  const datos = snap.data() ?? {}
  const filas = Array.isArray(datos['filas']) ? (datos['filas'] as T[]) : []
  return {
    periodo,
    origen: datos['origen'] === 'api' ? 'api' : 'archivo',
    importadoEn: String(datos['importadoEn'] ?? ''),
    importadoPor: String(datos['importadoPor'] ?? ''),
    filas,
    ticket: typeof datos['ticket'] === 'string' ? datos['ticket'] : null,
    pendiente: datos['pendiente'] === true,
  }
}
