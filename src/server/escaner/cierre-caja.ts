import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import type { QueryDocumentSnapshot } from 'firebase-admin/firestore'
import { bd, COLECCIONES } from '../firebase/admin.ts'
import { fallar } from '../errores.ts'
import {
  idDeCierreSemanal,
  inicioDeSemanaDeCierre,
  sanitizarEntradaDeCierre,
} from '../../domain/escaner/cierre-caja.ts'
import type { EntradaDeCierre } from '../../domain/escaner/cierre-caja.ts'
import {
  comienzoDelDiaEnLima,
  finExclusivoDelDiaEnLima,
} from '../../domain/anulacion/ventana.ts'
import { ventasDelDiaDeSucursalEnSoles } from '../../domain/comprobantes/cierre-por-local.ts'
import type { ComprobanteParaVentasDeCierre } from '../../domain/comprobantes/cierre-por-local.ts'
import { esLocal } from '../../domain/locales/mapa.ts'
import type { ActorDeCaja } from './actor.ts'
import {
  dictadoDeCierreVacio,
  MIN_AUDIO_BYTES_CIERRE,
  MIN_AUDIO_SEGUNDOS_CIERRE,
  normalizarAudioDeCierre,
  PROMPT_AUDIO_CIERRE,
  SCHEMA_AUDIO_CIERRE,
} from '../../domain/escaner/gemini-cierre.ts'
import type { ResultadoAudioDeCierre } from '../../domain/escaner/gemini-cierre.ts'
import { llamarGeminiConPartes } from '../asistencia/cliente-modelo.ts'

const FECHA = /^\d{4}-\d{2}-\d{2}$/
const AUDIO_MAX_BYTES = 4_000_000
const PAGINA_COMPROBANTES = 300

function cierreCol() {
  return bd().collection(COLECCIONES.cierresDeCaja)
}

export async function leerCierreDelDia(
  actor: ActorDeCaja,
  dateKey: string,
): Promise<EntradaDeCierre | null> {
  if (!FECHA.test(dateKey)) fallar('peticion_invalida', { campo: 'dateKey' })
  const weekStart = inicioDeSemanaDeCierre(dateKey)
  const snap = await cierreCol()
    .doc(idDeCierreSemanal(actor.sucursal, weekStart))
    .get()
  if (!snap.exists) return null
  const days = snap.get('days')
  if (!days || typeof days !== 'object') return null
  const raw = (days as Record<string, unknown>)[dateKey]
  if (!raw || typeof raw !== 'object') return null
  return sanitizarEntradaDeCierre(raw)
}

export async function ventasDelSistemaParaCierre(
  actor: ActorDeCaja,
  dateKey: string,
): Promise<number> {
  if (!FECHA.test(dateKey)) fallar('peticion_invalida', { campo: 'dateKey' })
  const desde = comienzoDelDiaEnLima(dateKey)
  const hasta = finExclusivoDelDiaEnLima(dateKey)
  const items: ComprobanteParaVentasDeCierre[] = []
  let cursor: QueryDocumentSnapshot | undefined
  for (;;) {
    let consulta = bd()
      .collection(COLECCIONES.comprobantes)
      .where('emitidoEn', '>=', Timestamp.fromDate(desde))
      .where('emitidoEn', '<', Timestamp.fromDate(hasta))
      .orderBy('emitidoEn', 'asc')
      .select('tipoDocumento', 'estado', 'total', 'local', 'emitidoEn')
      .limit(PAGINA_COMPROBANTES)
    if (cursor !== undefined) consulta = consulta.startAfter(cursor)
    const pagina = await consulta.get()
    for (const documento of pagina.docs) {
      const datos = documento.data()
      const emitido = datos['emitidoEn']
      items.push({
        estado: typeof datos['estado'] === 'string' ? datos['estado'] : '',
        tipoDocumento:
          typeof datos['tipoDocumento'] === 'string'
            ? datos['tipoDocumento']
            : '',
        total: typeof datos['total'] === 'number' ? datos['total'] : 0,
        local: esLocal(datos['local']) ? datos['local'] : null,
        emitidoEn:
          emitido instanceof Timestamp ? emitido.toDate() : new Date(0),
      })
    }
    if (pagina.size < PAGINA_COMPROBANTES) break
    cursor = pagina.docs.at(-1)
  }
  return ventasDelDiaDeSucursalEnSoles(items, actor.sucursal, dateKey)
}

export async function abrirCierreDelDia(
  actor: ActorDeCaja,
  dateKey: string,
): Promise<{
  readonly dia: EntradaDeCierre | null
  readonly ventasDelSistema: number
}> {
  const dia = await leerCierreDelDia(actor, dateKey)
  if (dia !== null) return { dia, ventasDelSistema: dia.ventas }
  return {
    dia: null,
    ventasDelSistema: await ventasDelSistemaParaCierre(actor, dateKey),
  }
}

export async function guardarCierreDelDia(
  actor: ActorDeCaja,
  dateKey: string,
  entrada: EntradaDeCierre,
): Promise<{ weekStart: string }> {
  if (!FECHA.test(dateKey)) fallar('peticion_invalida', { campo: 'dateKey' })
  const weekStart = inicioDeSemanaDeCierre(dateKey)
  const ref = cierreCol().doc(idDeCierreSemanal(actor.sucursal, weekStart))
  const dayEntry = {
    ...sanitizarEntradaDeCierre(entrada),
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: actor.uid,
  }
  const existing = await ref.get()
  if (!existing.exists) {
    await ref.set({
      sucursal: actor.sucursal,
      weekStart,
      days: { [dateKey]: dayEntry },
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
    return { weekStart }
  }
  if (existing.get('sucursal') !== actor.sucursal) {
    fallar('rol_insuficiente', { rol: 'cajero' })
  }
  await ref.update({
    sucursal: actor.sucursal,
    weekStart,
    [`days.${dateKey}`]: dayEntry,
    updatedAt: FieldValue.serverTimestamp(),
  })
  return { weekStart }
}

export async function analizarAudioDeCierre(entrada: {
  readonly audioBase64: string
  readonly mimeType: string
  readonly durationSec: number
}): Promise<ResultadoAudioDeCierre> {
  if (entrada.durationSec < MIN_AUDIO_SEGUNDOS_CIERRE) {
    fallar('peticion_invalida', { campo: 'durationSec' })
  }
  let bytes: Buffer
  try {
    bytes = Buffer.from(entrada.audioBase64, 'base64')
  } catch {
    fallar('peticion_invalida', { campo: 'audioBase64' })
  }
  if (bytes.length < MIN_AUDIO_BYTES_CIERRE || bytes.length > AUDIO_MAX_BYTES) {
    fallar('peticion_invalida', { campo: 'audioBase64' })
  }
  const mimeType = entrada.mimeType.startsWith('audio/')
    ? entrada.mimeType
    : 'audio/webm'
  const json = await llamarGeminiConPartes({
    partes: [
      { text: PROMPT_AUDIO_CIERRE },
      {
        inlineData: {
          mimeType,
          data: bytes.toString('base64'),
        },
      },
    ],
    schema: SCHEMA_AUDIO_CIERRE,
    timeoutMs: 25_000,
  })
  const parsed = normalizarAudioDeCierre(json)
  if (dictadoDeCierreVacio(parsed)) {
    fallar('peticion_invalida', { campo: 'audio' })
  }
  return parsed
}
