import { FieldValue } from 'firebase-admin/firestore'
import { bd, COLECCIONES } from '../firebase/admin.ts'
import { fallar } from '../errores.ts'
import {
  idDeCierreSemanal,
  inicioDeSemanaDeCierre,
  sanitizarEntradaDeCierre,
} from '../../domain/escaner/cierre-caja.ts'
import type { EntradaDeCierre } from '../../domain/escaner/cierre-caja.ts'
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
