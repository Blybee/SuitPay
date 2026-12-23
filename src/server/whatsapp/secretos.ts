/**
 * Secretos de WhatsApp Cloud API. Solo servidor. Nunca se registran valores.
 *
 * WHATSAPP_VERIFY_TOKEN  — el Verify Token del panel de Webhooks
 * WHATSAPP_APP_SECRET    — App Secret, para X-Hub-Signature-256
 * WHATSAPP_ACCESS_TOKEN  — token para GET del media id y descarga
 * WHATSAPP_GRAPH_VERSION — opcional, p. ej. v22.0
 */

function leer(nombre: string): string {
  const valor = process.env[nombre]
  return typeof valor === 'string' ? valor.trim() : ''
}

export interface SecretosWhatsApp {
  readonly verifyToken: string
  readonly appSecret: string
  readonly accessToken: string
  readonly graphVersion: string
}

export function secretosWhatsApp(): SecretosWhatsApp {
  return {
    verifyToken: leer('WHATSAPP_VERIFY_TOKEN'),
    appSecret: leer('WHATSAPP_APP_SECRET'),
    accessToken: leer('WHATSAPP_ACCESS_TOKEN'),
    graphVersion: leer('WHATSAPP_GRAPH_VERSION') || 'v22.0',
  }
}

/** El webhook de avisos exige los tres secretos. Sin ellos queda apagado. */
export function webhookWhatsAppEncendido(
  secretos: SecretosWhatsApp = secretosWhatsApp(),
): boolean {
  return (
    secretos.verifyToken !== '' &&
    secretos.appSecret !== '' &&
    secretos.accessToken !== ''
  )
}

export function verificacionWhatsAppEncendida(
  secretos: SecretosWhatsApp = secretosWhatsApp(),
): boolean {
  return secretos.verifyToken !== ''
}

export function cargadorInternoWhatsAppPermitido(): boolean {
  if (process.env.NODE_ENV === 'production') return false // pragma: allowlist secret
  if (process.env.FIRESTORE_EMULATOR_HOST) return true
  return process.env.NODE_ENV !== 'production'
}
