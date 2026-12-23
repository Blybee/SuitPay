import { FieldValue } from 'firebase-admin/firestore'
import { bd, COLECCIONES } from '../firebase/admin.ts'
import {
  extraerFotosDeAviso,
  idDocumentoDeMensaje,
} from '../../domain/whatsapp/payload.ts'
import type { FotoEntranteWhatsApp } from '../../domain/whatsapp/payload.ts'
import { sucursalDePhoneNumberId } from '../../domain/whatsapp/sucursal-numero.ts'
import { descargarMedioWhatsApp } from './medios-meta.ts'
import { guardarMedioWhatsApp } from './almacen.ts'
import type { SucursalDeCaja } from '../../domain/escaner/sucursal.ts'

export interface MedioListo {
  readonly bytes: Buffer
  readonly mimeType: string
}

export type DescargarMedio = (foto: FotoEntranteWhatsApp) => Promise<MedioListo>

async function tablaDeNumeros(): Promise<Map<string, unknown>> {
  const snap = await bd().collection(COLECCIONES.whatsappNumeros).get()
  const tabla = new Map<string, unknown>()
  for (const doc of snap.docs) {
    tabla.set(doc.id, doc.get('sucursal'))
  }
  return tabla
}

export async function recibirFotoWhatsApp(
  foto: FotoEntranteWhatsApp,
  descargar: DescargarMedio,
  tabla?: ReadonlyMap<string, unknown>,
): Promise<'creada' | 'duplicada'> {
  const documentoId = idDocumentoDeMensaje(foto.mensajeId)
  const ref = bd().collection(COLECCIONES.whatsappFotos).doc(documentoId)
  const existente = await ref.get()
  if (existente.exists) return 'duplicada'

  const mapa = tabla ?? (await tablaDeNumeros())
  const sucursal: SucursalDeCaja | null = sucursalDePhoneNumberId(
    foto.phoneNumberId,
    mapa,
  )
  const medio = await descargar(foto)
  const guardado = await guardarMedioWhatsApp({
    documentoId,
    sucursal,
    bytes: medio.bytes,
    mimeType: medio.mimeType || foto.mimeType,
  })

  try {
    await ref.create({
      mensajeId: foto.mensajeId,
      phoneNumberId: foto.phoneNumberId,
      mediaId: foto.mediaId,
      nombrePerfil: foto.nombrePerfil,
      telefono: foto.telefono,
      timestampUnix: foto.timestampUnix,
      recibidoEn: FieldValue.serverTimestamp(),
      sucursal,
      estado: 'sin_revisar',
      procesada: false, // pragma: allowlist secret
      mimeType: guardado.mimeType,
      tipo: foto.tipo,
      nombreArchivo: foto.nombreArchivo,
      almacen: guardado.almacen,
      ruta: guardado.ruta,
      origen: 'whatsapp',
    })
    return 'creada'
  } catch (error) {
    const codigo =
      error !== null && typeof error === 'object' && 'code' in error
        ? error.code
        : undefined
    if (codigo === 6 || codigo === 'already-exists') return 'duplicada'
    throw error
  }
}

export async function recibirAvisoWhatsApp(
  cuerpo: unknown,
  descargar: DescargarMedio = async (foto) =>
    descargarMedioWhatsApp({
      mediaId: foto.mediaId,
      phoneNumberId: foto.phoneNumberId,
      mimeSugerido: foto.mimeType,
    }),
): Promise<{ creadas: number; duplicadas: number }> {
  const fotos = extraerFotosDeAviso(cuerpo)
  const tabla = await tablaDeNumeros()
  let creadas = 0
  let duplicadas = 0
  for (const foto of fotos) {
    const resultado = await recibirFotoWhatsApp(foto, descargar, tabla)
    if (resultado === 'creada') creadas += 1
    else duplicadas += 1
  }
  return { creadas, duplicadas }
}
