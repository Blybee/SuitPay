import { FieldValue } from 'firebase-admin/firestore'
import { storage, storageBucketDelEntorno } from '../firebase/admin.ts'
import { fallar } from '../errores.ts'
import {
  dailyPaymentIdForImage,
  isAlreadyExistsError,
} from '../../domain/escaner/id-pago.ts'
import { documentoDesdeTextoOcr } from '../../domain/escaner/documento-ocr.ts'
import { porcentajeDeConfianza } from '../../domain/escaner/confianza.ts'
import { shouldEnqueueOcrVerification } from '../../domain/escaner/yape-match.ts'
import { isRecognizedAmount } from '../../domain/escaner/monto.ts'
import { getPeruDateString } from '../../domain/escaner/parsear-pago.ts'
import type { ResultadoGeminiPago } from '../../domain/escaner/gemini-pago.ts'
import type { ActorDeCaja } from './actor.ts'
import { paymentCol, pendingCol } from './yape-repo.ts'
import { openYapePending } from './yape-pendientes.ts'
import { leerTextoConVision } from './vision.ts'
import { analizarImagenDePago } from './gemini.ts'
import { horaPagoORecepcion } from '../../domain/whatsapp/presentacion.ts'

const RAW_TEXT_MAX = 20_000
const RUTA_SALO = /^scanner-salo\/([^/]+)\/([^/]+)$/
const RUTA_VISION = /^scanner\/([^/]+)\/([^/]+)$/
const RUTA_IA = /^scanner-ai\/([^/]+)\/([^/]+)$/

function rutaDelActor(filePath: string, uid: string, patron: RegExp): boolean {
  const match = patron.exec(filePath)
  return match !== null && match[1] === uid
}

async function exigirImagen(filePath: string): Promise<{
  gsUri: string
  bytes: Buffer
  mimeType: string
}> {
  const bucketName = storageBucketDelEntorno()
  if (!bucketName) fallar('servicio_no_disponible')
  const archivo = storage().bucket(bucketName).file(filePath)
  const [existe] = await archivo.exists()
  if (!existe) fallar('no_encontrado', { recurso: 'imagen' })
  const [bytes] = await archivo.download()
  const [meta] = await archivo.getMetadata()
  const mimeType =
    typeof meta.contentType === 'string' &&
    meta.contentType.startsWith('image/')
      ? meta.contentType
      : 'image/jpeg'
  return {
    gsUri: `gs://${bucketName}/${filePath}`,
    bytes,
    mimeType,
  }
}

export async function escribirCobroOcr(entrada: {
  filePath: string
  data: Record<string, unknown>
  actor: ActorDeCaja
  amount: number
  paymentMethod: string
  transactionCode: string
  mode: 'ocr' | 'ai'
}): Promise<'created' | 'already-exists'> {
  const id = dailyPaymentIdForImage(entrada.filePath)
  const payRef = paymentCol().doc(id)
  const enqueue = shouldEnqueueOcrVerification({
    mode: entrada.mode,
    paymentMethod: entrada.paymentMethod,
    amount: entrada.amount,
  })

  if (!enqueue) {
    try {
      await payRef.create(entrada.data)
      return 'created'
    } catch (error) {
      if (isAlreadyExistsError(error)) return 'already-exists'
      throw error
    }
  }

  const pendingRef = pendingCol().doc()
  try {
    await openYapePending({
      amount: entrada.amount,
      sucursal: entrada.actor.sucursal,
      userId: entrada.actor.uid,
      nowMs: Date.now(),
      origin: 'ocr',
      linkedPaymentId: payRef.id,
      ocrTransactionCode: entrada.transactionCode,
      pendingRef,
      seedPayment: {
        ref: payRef,
        data: { ...entrada.data, yapePendingId: pendingRef.id },
      },
    })
    return 'created'
  } catch (error) {
    if (isAlreadyExistsError(error)) return 'already-exists'
    throw error
  }
}

export async function registrarPagoSaloOcr(
  actor: ActorDeCaja,
  filePath: string,
  rawText: string,
): Promise<'created' | 'already-exists' | 'unrecognized'> {
  if (!rutaDelActor(filePath, actor.uid, RUTA_SALO)) {
    fallar('peticion_invalida', { campo: 'filePath' })
  }
  const text = rawText.trim()
  if (!text) fallar('peticion_invalida', { campo: 'rawText' })
  if (text.length > RAW_TEXT_MAX) {
    fallar('peticion_invalida', { campo: 'rawText' })
  }
  const imagen = await exigirImagen(filePath)
  const documento = documentoDesdeTextoOcr({
    texto: text,
    imageUrl: imagen.gsUri,
    userId: actor.uid,
    sucursal: actor.sucursal,
    ocrEngine: 'salo',
  })
  if (documento === null) return 'unrecognized'
  return escribirCobroOcr({
    filePath,
    actor,
    amount: documento.amount,
    paymentMethod: documento.paymentMethod,
    transactionCode: documento.transactionCode,
    mode: 'ocr',
    data: {
      ...documento,
      createdAt: FieldValue.serverTimestamp(),
    },
  })
}

export async function procesarImagenVision(
  actor: ActorDeCaja,
  filePath: string,
): Promise<'created' | 'already-exists' | 'unrecognized'> {
  if (!rutaDelActor(filePath, actor.uid, RUTA_VISION)) {
    fallar('peticion_invalida', { campo: 'filePath' })
  }
  const imagen = await exigirImagen(filePath)
  const texto = await leerTextoConVision(imagen.gsUri)
  if (!texto) return 'unrecognized'
  const documento = documentoDesdeTextoOcr({
    texto,
    imageUrl: imagen.gsUri,
    userId: actor.uid,
    sucursal: actor.sucursal,
  })
  if (documento === null) return 'unrecognized'
  return escribirCobroOcr({
    filePath,
    actor,
    amount: documento.amount,
    paymentMethod: documento.paymentMethod,
    transactionCode: documento.transactionCode,
    mode: 'ocr',
    data: {
      ...documento,
      createdAt: FieldValue.serverTimestamp(),
    },
  })
}

export async function registrarPagoGemini(
  actor: ActorDeCaja,
  filePath: string,
): Promise<'created' | 'already-exists' | 'unrecognized'> {
  if (!rutaDelActor(filePath, actor.uid, RUTA_IA)) {
    fallar('peticion_invalida', { campo: 'filePath' })
  }
  const imagen = await exigirImagen(filePath)
  const parsed: ResultadoGeminiPago = await analizarImagenDePago(
    imagen.bytes,
    imagen.mimeType,
  )
  if (!isRecognizedAmount(parsed.amount)) return 'unrecognized'
  return escribirCobroOcr({
    filePath,
    actor,
    amount: parsed.amount,
    paymentMethod: parsed.paymentMethod,
    transactionCode: parsed.transactionCode,
    mode: 'ai',
    data: {
      imageUrl: imagen.gsUri,
      amount: parsed.amount,
      paymentMethod: parsed.paymentMethod,
      transactionCode: parsed.transactionCode,
      paymentTime: parsed.paymentTime,
      destinatario: parsed.destinatario,
      destinatarioIdentificado: parsed.destinatarioIdentificado,
      manualVerified: false, // pragma: allowlist secret
      ocrRawText: parsed.rawText,
      confidence: porcentajeDeConfianza(parsed.confidence),
      paymentDate: getPeruDateString(),
      userId: actor.uid,
      sucursal: actor.sucursal,
      source: 'gemini',
      createdAt: FieldValue.serverTimestamp(),
    },
  })
}

const RUTA_WHATSAPP = /^whatsapp\/(lampa|paruro|sin-tienda)\/([^/]+)$/

/**
 * Misma lectura Gemini que `registrarPagoGemini`, para una foto ya bajada
 * (WhatsApp). No duplica el modelo: llama a `analizarImagenDePago`.
 */
export async function registrarPagoGeminiDesdeBytes(
  actor: ActorDeCaja,
  filePath: string,
  bytes: Buffer,
  mimeType: string,
  imageUrl: string,
  source: string,
  timestampUnix = 0,
): Promise<'created' | 'already-exists' | 'unrecognized'> {
  if (!RUTA_WHATSAPP.test(filePath)) {
    fallar('peticion_invalida', { campo: 'filePath' })
  }
  if (
    process.env.FIRESTORE_EMULATOR_HOST &&
    process.env.ASISTENCIA_SIMULADA === 'true'
  ) {
    return escribirCobroOcr({
      filePath,
      actor,
      amount: 18.5,
      paymentMethod: 'plin',
      transactionCode: 'WA-SIM',
      mode: 'ai',
      data: {
        imageUrl,
        amount: 18.5,
        paymentMethod: 'plin',
        transactionCode: 'WA-SIM',
        paymentTime: horaPagoORecepcion('', timestampUnix),
        destinatario: '',
        destinatarioIdentificado: false, // pragma: allowlist secret
        manualVerified: false, // pragma: allowlist secret
        ocrRawText: 'simulado-emulador',
        confidence: porcentajeDeConfianza(1),
        paymentDate: getPeruDateString(),
        userId: actor.uid,
        sucursal: actor.sucursal,
        source,
        createdAt: FieldValue.serverTimestamp(),
      },
    })
  }
  const parsed: ResultadoGeminiPago = await analizarImagenDePago(
    bytes,
    mimeType,
  )
  if (!isRecognizedAmount(parsed.amount)) return 'unrecognized'
  return escribirCobroOcr({
    filePath,
    actor,
    amount: parsed.amount,
    paymentMethod: parsed.paymentMethod,
    transactionCode: parsed.transactionCode,
    mode: 'ai',
    data: {
      imageUrl,
      amount: parsed.amount,
      paymentMethod: parsed.paymentMethod,
      transactionCode: parsed.transactionCode,
      paymentTime: horaPagoORecepcion(parsed.paymentTime, timestampUnix),
      destinatario: parsed.destinatario,
      destinatarioIdentificado: parsed.destinatarioIdentificado,
      manualVerified: false, // pragma: allowlist secret
      ocrRawText: parsed.rawText,
      confidence: porcentajeDeConfianza(parsed.confidence),
      paymentDate: getPeruDateString(),
      userId: actor.uid,
      sucursal: actor.sucursal,
      source,
      createdAt: FieldValue.serverTimestamp(),
    },
  })
}

/**
 * Misma tubería Vision + `documentoDesdeTextoOcr` que `procesarImagenVision`.
 */
export async function procesarImagenVisionDesdeTexto(
  actor: ActorDeCaja,
  filePath: string,
  texto: string,
  imageUrl: string,
  source: string,
  timestampUnix = 0,
): Promise<'created' | 'already-exists' | 'unrecognized'> {
  if (!RUTA_WHATSAPP.test(filePath)) {
    fallar('peticion_invalida', { campo: 'filePath' })
  }
  const documento = documentoDesdeTextoOcr({
    texto,
    imageUrl,
    userId: actor.uid,
    sucursal: actor.sucursal,
  })
  if (documento === null) return 'unrecognized'
  return escribirCobroOcr({
    filePath,
    actor,
    amount: documento.amount,
    paymentMethod: documento.paymentMethod,
    transactionCode: documento.transactionCode,
    mode: 'ocr',
    data: {
      ...documento,
      paymentTime: horaPagoORecepcion(documento.paymentTime, timestampUnix),
      source,
      createdAt: FieldValue.serverTimestamp(),
    },
  })
}
