import { llamarGeminiConPartes } from '../asistencia/cliente-modelo.ts'
import {
  PROMPT_IMAGEN_PAGO,
  SCHEMA_IMAGEN_PAGO,
  normalizarResultadoGemini,
} from '../../domain/escaner/gemini-pago.ts'
import type { ResultadoGeminiPago } from '../../domain/escaner/gemini-pago.ts'
import { fallar } from '../errores.ts'

const TIEMPO_GEMINI_MS = 20_000

export async function analizarImagenDePago(
  bytes: Buffer,
  mimeType: string,
): Promise<ResultadoGeminiPago> {
  if (process.env.ASISTENCIA_SIMULADA === 'true') {
    fallar('asistencia_no_disponible', { motivo: 'simulada' })
  }
  const json = await llamarGeminiConPartes({
    partes: [
      { text: PROMPT_IMAGEN_PAGO },
      {
        inlineData: {
          mimeType,
          data: bytes.toString('base64'),
        },
      },
    ],
    schema: SCHEMA_IMAGEN_PAGO,
    timeoutMs: TIEMPO_GEMINI_MS,
  })
  return normalizarResultadoGemini(json)
}
