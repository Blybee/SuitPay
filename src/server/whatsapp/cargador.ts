import { fallar } from '../errores.ts'
import type { Identidad } from '../auth/verificar.ts'
import { exigirActorDeCaja } from '../escaner/actor.ts'
import { recibirFotoWhatsApp } from './recibir.ts'
import { cargadorInternoWhatsAppPermitido } from './secretos.ts'
import type { FotoEntranteWhatsApp } from '../../domain/whatsapp/payload.ts'

export async function cargarFotoInternaWhatsApp(
  identidad: Identidad,
  entrada: {
    readonly mensajeId: string
    readonly phoneNumberId: string
    readonly nombrePerfil: string
    readonly telefono: string
    readonly mimeType: string
    readonly base64: string
    readonly timestampUnix?: number
  },
): Promise<'creada' | 'duplicada'> {
  if (!cargadorInternoWhatsAppPermitido()) {
    fallar('rol_insuficiente')
  }
  if (identidad.rol !== 'administrador' && identidad.rol !== 'jefe') {
    fallar('rol_insuficiente')
  }
  await exigirActorDeCaja(identidad)
  const bytes = Buffer.from(entrada.base64, 'base64')
  if (bytes.length < 8 || bytes.length > 8 * 1024 * 1024) {
    fallar('peticion_invalida', { campo: 'base64' })
  }
  const foto: FotoEntranteWhatsApp = {
    mensajeId: entrada.mensajeId,
    phoneNumberId: entrada.phoneNumberId,
    mediaId: `interno-${entrada.mensajeId}`,
    mimeType: entrada.mimeType,
    nombrePerfil: entrada.nombrePerfil,
    telefono: entrada.telefono,
    timestampUnix: entrada.timestampUnix ?? Math.floor(Date.now() / 1000),
    tipo: entrada.mimeType === 'application/pdf' ? 'document' : 'image',
    nombreArchivo: '',
  }
  return recibirFotoWhatsApp(foto, async () => ({
    bytes,
    mimeType: entrada.mimeType,
  }))
}
