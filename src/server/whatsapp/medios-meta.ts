import { secretosWhatsApp } from './secretos.ts'

/**
 * Descarga de medios Cloud API:
 * 1. GET /{MEDIA_ID}?phone_number_id=… con Bearer
 * 2. GET de la URL devuelta, también con Bearer
 * https://developers.facebook.com/docs/whatsapp/cloud-api/reference/media
 *
 * Si el webhook ya trae `url` (despliegue gradual desde nov 2025), igual se
 * consulta el id: la URL caduca a los 5 minutos.
 */

export interface MedioDescargado {
  readonly bytes: Buffer
  readonly mimeType: string
}

export async function descargarMedioWhatsApp(entrada: {
  readonly mediaId: string
  readonly phoneNumberId: string
  readonly mimeSugerido: string
  readonly fetchFn?: typeof fetch
}): Promise<MedioDescargado> {
  const secretos = secretosWhatsApp()
  if (secretos.accessToken === '') {
    throw new Error('whatsapp_sin_token')
  }
  const fetchFn = entrada.fetchFn ?? fetch
  const version = secretos.graphVersion
  const consulta = new URL(
    `https://graph.facebook.com/${version}/${encodeURIComponent(entrada.mediaId)}`,
  )
  if (entrada.phoneNumberId !== '') {
    consulta.searchParams.set('phone_number_id', entrada.phoneNumberId)
  }
  const meta = await fetchFn(consulta, {
    headers: { Authorization: `Bearer ${secretos.accessToken}` },
  })
  if (!meta.ok) {
    throw new Error('whatsapp_media_url')
  }
  const json = (await meta.json()) as { url?: unknown; mime_type?: unknown }
  if (typeof json.url !== 'string' || json.url === '') {
    throw new Error('whatsapp_media_url')
  }
  const binario = await fetchFn(json.url, {
    headers: { Authorization: `Bearer ${secretos.accessToken}` },
  })
  if (!binario.ok) {
    throw new Error('whatsapp_media_descarga')
  }
  const bytes = Buffer.from(await binario.arrayBuffer())
  const mimeCabecera = binario.headers.get('content-type') ?? ''
  const mimeType =
    (typeof json.mime_type === 'string' && json.mime_type) ||
    mimeCabecera.split(';')[0]?.trim() ||
    entrada.mimeSugerido ||
    'image/jpeg'
  return { bytes, mimeType }
}
