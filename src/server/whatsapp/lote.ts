import { FieldValue } from 'firebase-admin/firestore'
import { fallar } from '../errores.ts'
import { bd, COLECCIONES, storageBucketDelEntorno } from '../firebase/admin.ts'
import { exigirActorDeCaja } from '../escaner/actor.ts'
import type { Identidad } from '../auth/verificar.ts'
import { esSucursalDeCaja } from '../../domain/escaner/sucursal.ts'
import { dailyPaymentIdForImage } from '../../domain/escaner/id-pago.ts'
import { fotoEntraAlLote } from '../../domain/whatsapp/estados.ts'
import type { ResultadoDeLoteWhatsApp } from '../../domain/whatsapp/estados.ts'
import { cajeroVeFoto } from '../../domain/whatsapp/sucursal-numero.ts'
import { leerMedioWhatsApp } from './almacen.ts'
import {
  procesarImagenVisionDesdeTexto,
  registrarPagoGeminiDesdeBytes,
} from '../escaner/registrar-ocr.ts'
import { leerTextoConVision } from '../escaner/vision.ts'
import { paymentCol, pendingCol } from '../escaner/yape-repo.ts'

export interface ItemResultadoLote {
  readonly fotoId: string
  readonly resultado: ResultadoDeLoteWhatsApp
  readonly motivo: string
}

function rutaLogica(
  sucursal: 'lampa' | 'paruro',
  fotoId: string,
  mimeType: string,
): string {
  const ext =
    mimeType === 'application/pdf'
      ? 'pdf'
      : mimeType === 'image/png'
        ? 'png'
        : 'jpg'
  return `whatsapp/${sucursal}/${fotoId}.${ext}`
}

async function resultadoTrasEscritura(
  filePath: string,
  escrito: 'created' | 'already-exists' | 'unrecognized',
): Promise<ItemResultadoLote['resultado']> {
  if (escrito === 'unrecognized') return 'error'
  if (escrito === 'already-exists') return 'omitida'
  const pagoId = dailyPaymentIdForImage(filePath)
  const pago = await paymentCol().doc(pagoId).get()
  const pendingId = pago.get('yapePendingId')
  if (typeof pendingId === 'string' && pendingId !== '') {
    const pending = await pendingCol().doc(pendingId).get()
    const status = pending.get('status')
    if (status === 'doubt' || status === 'waiting') return 'en_duda'
  }
  return 'registrada'
}

export async function procesarLoteWhatsApp(
  identidad: Identidad,
  fotoIds: readonly string[],
  modo: 'ocr' | 'ia',
): Promise<ItemResultadoLote[]> {
  if (identidad.rol === 'jefe') fallar('rol_insuficiente')
  const actor = await exigirActorDeCaja(identidad)
  const salida: ItemResultadoLote[] = []

  for (const fotoId of fotoIds) {
    const ref = bd().collection(COLECCIONES.whatsappFotos).doc(fotoId)
    const snap = await ref.get()
    if (!snap.exists) {
      salida.push({ fotoId, resultado: 'error', motivo: 'no_encontrada' })
      continue
    }
    const sucursal = esSucursalDeCaja(snap.get('sucursal'))
      ? snap.get('sucursal')
      : null
    if (
      !cajeroVeFoto({
        rol: identidad.rol,
        sucursalCajero: actor.sucursal,
        sucursalFoto: sucursal,
      })
    ) {
      salida.push({ fotoId, resultado: 'omitida', motivo: 'sucursal' })
      continue
    }
    if (sucursal === null) {
      salida.push({ fotoId, resultado: 'omitida', motivo: 'sin_tienda' })
      continue
    }
    if (identidad.rol === 'cajero' && actor.sucursal !== sucursal) {
      salida.push({ fotoId, resultado: 'omitida', motivo: 'sucursal' })
      continue
    }
    if (snap.get('quitada') === true) {
      salida.push({ fotoId, resultado: 'omitida', motivo: 'quitada' })
      continue
    }
    if (
      !fotoEntraAlLote({
        estado: snap.get('estado'),
        procesada: snap.get('procesada'),
        quitada: snap.get('quitada'),
      })
    ) {
      salida.push({
        fotoId,
        resultado: 'omitida',
        motivo:
          snap.get('procesada') === true ? 'ya_procesada' : 'no_marcada_pago',
      })
      continue
    }

    const timestampUnix =
      typeof snap.get('timestampUnix') === 'number'
        ? snap.get('timestampUnix')
        : 0
    const mimeType =
      typeof snap.get('mimeType') === 'string'
        ? snap.get('mimeType')
        : 'image/jpeg'
    const medio = await leerMedioWhatsApp({
      documentoId: fotoId,
      almacen: snap.get('almacen'),
      ruta: snap.get('ruta'),
      mimeType,
    })
    if (medio === null) {
      salida.push({ fotoId, resultado: 'error', motivo: 'sin_medio' })
      continue
    }

    const filePath = rutaLogica(sucursal, fotoId, medio.mimeType)
    const bucket = storageBucketDelEntorno()
    const imageUrl =
      snap.get('almacen') === 'storage' &&
      typeof snap.get('ruta') === 'string' &&
      bucket
        ? `gs://${bucket}/${snap.get('ruta')}`
        : filePath

    try {
      let escrito: 'created' | 'already-exists' | 'unrecognized'
      if (modo === 'ia' || medio.mimeType === 'application/pdf') {
        escrito = await registrarPagoGeminiDesdeBytes(
          { ...actor, sucursal },
          filePath,
          medio.bytes,
          medio.mimeType === 'application/pdf'
            ? 'application/pdf'
            : medio.mimeType,
          imageUrl,
          'whatsapp',
          timestampUnix,
        )
      } else {
        if (!imageUrl.startsWith('gs://')) {
          escrito = await registrarPagoGeminiDesdeBytes(
            { ...actor, sucursal },
            filePath,
            medio.bytes,
            medio.mimeType,
            imageUrl,
            'whatsapp',
            timestampUnix,
          )
        } else {
          const texto = await leerTextoConVision(imageUrl)
          if (!texto) {
            salida.push({
              fotoId,
              resultado: 'error',
              motivo: 'sin_texto',
            })
            continue
          }
          escrito = await procesarImagenVisionDesdeTexto(
            { ...actor, sucursal },
            filePath,
            texto,
            imageUrl,
            'whatsapp',
            timestampUnix,
          )
        }
      }
      const resultado = await resultadoTrasEscritura(filePath, escrito)
      if (resultado === 'registrada' || resultado === 'en_duda') {
        await ref.update({
          procesada: true,
          procesadaEn: FieldValue.serverTimestamp(),
          dailyPaymentId: dailyPaymentIdForImage(filePath),
        })
      }
      salida.push({
        fotoId,
        resultado: escrito === 'unrecognized' ? 'error' : resultado,
        motivo: escrito === 'unrecognized' ? 'no_reconocido' : resultado,
      })
    } catch (error) {
      salida.push({
        fotoId,
        resultado: 'error',
        motivo: error instanceof Error ? error.message : 'fallo',
      })
    }
  }
  return salida
}
