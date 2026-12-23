/**
 * Extrae fotos de un aviso `messages` de WhatsApp Cloud API.
 * Contrato: metadata.phone_number_id, contacts, messages type image|document.
 * https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/components
 * https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/image
 * https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/document
 */

export interface FotoEntranteWhatsApp {
  readonly mensajeId: string
  readonly phoneNumberId: string
  readonly mediaId: string
  readonly mimeType: string
  readonly nombrePerfil: string
  readonly telefono: string
  readonly timestampUnix: number
  readonly tipo: 'image' | 'document'
  readonly nombreArchivo: string
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : ''
}

function mimeAceptado(mime: string, tipo: 'image' | 'document'): boolean {
  const bajo = mime.toLowerCase()
  if (tipo === 'image') return bajo.startsWith('image/')
  return bajo.startsWith('image/') || bajo === 'application/pdf'
}

function contactoDe(
  contactos: unknown,
  from: string,
  fromUserId: string,
): { nombre: string; telefono: string } {
  if (!Array.isArray(contactos)) {
    return { nombre: '', telefono: from }
  }
  for (const item of contactos) {
    if (item === null || typeof item !== 'object') continue
    const c = item as Record<string, unknown>
    const waId = texto(c.wa_id)
    const userId = texto(c.user_id)
    const coincide =
      (from !== '' && waId === from) ||
      (fromUserId !== '' && userId === fromUserId) ||
      (from === '' && fromUserId === '')
    if (!coincide && contactos.length > 1) continue
    const perfil =
      c.profile !== null && typeof c.profile === 'object'
        ? (c.profile as Record<string, unknown>)
        : {}
    return {
      nombre: texto(perfil.name),
      telefono: waId || from,
    }
  }
  return { nombre: '', telefono: from }
}

function fotoDeMensaje(
  mensaje: unknown,
  phoneNumberId: string,
  contactos: unknown,
): FotoEntranteWhatsApp | null {
  if (mensaje === null || typeof mensaje !== 'object') return null
  const m = mensaje as Record<string, unknown>
  const tipo = texto(m.type)
  if (tipo !== 'image' && tipo !== 'document') return null
  const bloque = m[tipo]
  if (bloque === null || typeof bloque !== 'object') return null
  const media = bloque as Record<string, unknown>
  const mediaId = texto(media.id)
  const mensajeId = texto(m.id)
  if (mediaId === '' || mensajeId === '' || phoneNumberId === '') return null
  const mimeType =
    texto(media.mime_type) || (tipo === 'image' ? 'image/jpeg' : '')
  if (!mimeAceptado(mimeType, tipo)) return null
  const from = texto(m.from)
  const fromUserId = texto(m.from_user_id)
  const contacto = contactoDe(contactos, from, fromUserId)
  const ts = Number.parseInt(texto(m.timestamp), 10)
  return {
    mensajeId,
    phoneNumberId,
    mediaId,
    mimeType,
    nombrePerfil: contacto.nombre,
    telefono: contacto.telefono || fromUserId,
    timestampUnix: Number.isFinite(ts) ? ts : 0,
    tipo,
    nombreArchivo: texto(media.filename),
  }
}

export function extraerFotosDeAviso(cuerpo: unknown): FotoEntranteWhatsApp[] {
  if (cuerpo === null || typeof cuerpo !== 'object') return []
  const raiz = cuerpo as Record<string, unknown>
  if (raiz.object !== 'whatsapp_business_account') return []
  if (!Array.isArray(raiz.entry)) return []
  const fotos: FotoEntranteWhatsApp[] = []
  for (const entry of raiz.entry) {
    if (entry === null || typeof entry !== 'object') continue
    const cambios = (entry as Record<string, unknown>).changes
    if (!Array.isArray(cambios)) continue
    for (const cambio of cambios) {
      if (cambio === null || typeof cambio !== 'object') continue
      const value = (cambio as Record<string, unknown>).value
      if (value === null || typeof value !== 'object') continue
      const v = value as Record<string, unknown>
      const metadata =
        v.metadata !== null && typeof v.metadata === 'object'
          ? (v.metadata as Record<string, unknown>)
          : {}
      const phoneNumberId = texto(metadata.phone_number_id)
      if (!Array.isArray(v.messages)) continue
      for (const mensaje of v.messages) {
        const foto = fotoDeMensaje(mensaje, phoneNumberId, v.contacts)
        if (foto !== null) fotos.push(foto)
      }
    }
  }
  return fotos
}

/** Id de documento Firestore: el wamid de Meta, sin barras. */
export function idDocumentoDeMensaje(mensajeId: string): string {
  return mensajeId.replaceAll('/', '_').slice(0, 700)
}
