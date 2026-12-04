import type { Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore'
import {
  decisionDeBackfill,
} from '../../domain/locales/mapa.ts'
import type { ResultadoDeLocal } from '../../domain/locales/mapa.ts'
import { COLECCIONES, bd } from '../firebase/admin.ts'
import { localDeVendedor } from '../locales/de-vendedor.ts'
import { listarEstablecimientos } from '../series/gestionar.ts'

const PAGINA = 200

export interface DocumentoParaBackfill {
  readonly id: string
  readonly estado: string
  readonly local: unknown
  readonly creadoPor: string
}

export interface EscrituraDeBackfill {
  readonly id: string
  readonly local: 'lampa' | 'paruro'
  readonly establecimientoId: string
}

export interface PlanDeBackfill {
  readonly escrituras: readonly EscrituraDeBackfill[]
  readonly omitidas: Readonly<Record<string, number>>
}

/**
 * Decide el plan sin escribir. Una cotización que ya tiene local no se
 * toca, aunque el creador hoy pertenezca al otro local.
 */
export function aplicarBackfill(
  documentos: readonly DocumentoParaBackfill[],
  localDe: (uid: string) => ResultadoDeLocal,
): PlanDeBackfill {
  const escrituras: EscrituraDeBackfill[] = []
  const omitidas: Record<string, number> = {}
  for (const documento of documentos) {
    const decision = decisionDeBackfill({
      estado: documento.estado,
      localActual: documento.local,
      resultadoCreador: localDe(documento.creadoPor),
    })
    if (decision.accion === 'omitir') {
      omitidas[decision.motivo] = (omitidas[decision.motivo] ?? 0) + 1
      continue
    }
    escrituras.push({
      id: documento.id,
      local: decision.local,
      establecimientoId: decision.establecimientoId,
    })
  }
  return { escrituras, omitidas }
}

export interface InformeDeBackfill extends PlanDeBackfill {
  readonly aplicar: boolean
  readonly examinadas: number
}

/**
 * Rellena `local` en cotizaciones pendientes que no lo tienen.
 * Por omisión no escribe. Volver a correrlo no cambia las que ya tienen local.
 */
export async function backfillLocalDeCotizaciones(opciones: {
  readonly aplicar: boolean
  readonly base?: Firestore
  readonly localDe?: (uid: string) => Promise<ResultadoDeLocal>
}): Promise<InformeDeBackfill> {
  const base = opciones.base ?? bd()
  const cache = new Map<string, ResultadoDeLocal>()
  const localDe =
    opciones.localDe ??
    (async (uid: string) => {
      const guardado = cache.get(uid)
      if (guardado !== undefined) return guardado
      const rol = await rolDe(base, uid)
      const resultado = await resolverConCatalogo(uid, rol, base)
      cache.set(uid, resultado)
      return resultado
    })

  const documentos: DocumentoParaBackfill[] = []
  let cursor: QueryDocumentSnapshot | undefined
  for (;;) {
    let consulta = base
      .collection(COLECCIONES.cotizaciones)
      .where('estado', '==', 'pendiente')
      .orderBy('creadoEn', 'desc')
      .select('estado', 'local', 'creadoPor', 'creadoEn')
      .limit(PAGINA)
    if (cursor !== undefined) consulta = consulta.startAfter(cursor)
    const pagina = await consulta.get()
    for (const documento of pagina.docs) {
      const datos = documento.data()
      documentos.push({
        id: documento.id,
        estado: typeof datos['estado'] === 'string' ? datos['estado'] : '',
        local: datos['local'],
        creadoPor: typeof datos['creadoPor'] === 'string' ? datos['creadoPor'] : '',
      })
    }
    if (pagina.size < PAGINA) break
    const ultimo = pagina.docs.at(-1)
    if (ultimo === undefined) break
    cursor = ultimo
  }

  const locales = new Map<string, ResultadoDeLocal>()
  for (const documento of documentos) {
    if (locales.has(documento.creadoPor)) continue
    locales.set(documento.creadoPor, await localDe(documento.creadoPor))
  }
  const plan = aplicarBackfill(documentos, (uid) => {
    return (
      locales.get(uid) ?? {
        estado: 'sin_serie',
      }
    )
  })

  if (opciones.aplicar) {
    for (const escritura of plan.escrituras) {
      await base.collection(COLECCIONES.cotizaciones).doc(escritura.id).update({
        local: escritura.local,
        establecimientoId: escritura.establecimientoId,
      })
    }
  }

  return {
    aplicar: opciones.aplicar,
    examinadas: documentos.length,
    escrituras: plan.escrituras,
    omitidas: plan.omitidas,
  }
}

async function rolDe(base: Firestore, uid: string): Promise<string> {
  if (uid === '') return ''
  const ficha = await base.collection(COLECCIONES.usuarios).doc(uid).get()
  const rol = ficha.data()?.['rol']
  return typeof rol === 'string' ? rol : ''
}

async function resolverConCatalogo(
  uid: string,
  rol: string,
  base: Firestore,
): Promise<ResultadoDeLocal> {
  const preliminar = await localDeVendedor(uid, rol, { base })
  if (preliminar.estado !== 'desconocido') return preliminar
  try {
    const lista = await listarEstablecimientos()
    return localDeVendedor(uid, rol, {
      base,
      establecimientos: lista.map((cada) => ({
        id: cada.id,
        nombre: cada.nombre,
      })),
    })
  } catch (error) {
    console.error('[SuitPay] backfill sin catálogo de establecimientos', error)
    return preliminar
  }
}
