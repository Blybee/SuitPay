import { firmaHubValida } from '../../domain/whatsapp/firma.ts'
import {
  secretosWhatsApp,
  verificacionWhatsAppEncendida,
  webhookWhatsAppEncendido,
} from './secretos.ts'
import { recibirAvisoWhatsApp } from './recibir.ts'

/**
 * GET: verificación hub.mode / hub.verify_token / hub.challenge
 * POST: avisos firmados con X-Hub-Signature-256
 * https://developers.facebook.com/docs/graph-api/webhooks/getting-started
 * https://developers.facebook.com/docs/whatsapp/cloud-api/guides/set-up-webhooks
 */

function textoPlano(cuerpo: string, status: number): Response {
  return new Response(cuerpo, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}

export async function responderWebhookWhatsApp(
  request: Request,
): Promise<Response> {
  if (request.method === 'GET') {
    return verificarSuscripcion(request)
  }
  if (request.method === 'POST') {
    return recibirAviso(request)
  }
  return textoPlano('method-not-allowed', 405)
}

function verificarSuscripcion(request: Request): Response {
  if (!verificacionWhatsAppEncendida()) {
    return textoPlano('apagado', 503)
  }
  const url = new URL(request.url)
  const modo = url.searchParams.get('hub.mode')
  const token = url.searchParams.get('hub.verify_token')
  const challenge = url.searchParams.get('hub.challenge')
  const esperado = secretosWhatsApp().verifyToken
  if (modo !== 'subscribe' || token !== esperado || challenge === null) {
    return textoPlano('forbidden', 403)
  }
  return textoPlano(challenge, 200)
}

async function recibirAviso(request: Request): Promise<Response> {
  if (!webhookWhatsAppEncendido()) {
    return Response.json({ ok: true, apagado: true }, { status: 503 })
  }
  const cuerpoCrudo = await request.text()
  const firma = request.headers.get('x-hub-signature-256')
  if (!firmaHubValida(cuerpoCrudo, firma, secretosWhatsApp().appSecret)) {
    return Response.json(
      { ok: false, error: 'firma_invalida' }, // pragma: allowlist secret
      { status: 401 },
    )
  }
  let cuerpo: unknown
  try {
    cuerpo = JSON.parse(cuerpoCrudo) as unknown
  } catch {
    return Response.json({ ok: false, error: 'json' }, { status: 400 }) // pragma: allowlist secret
  }
  try {
    const resultado = await recibirAvisoWhatsApp(cuerpo)
    return Response.json({ ok: true, ...resultado }, { status: 200 })
  } catch (error) {
    console.error(
      '[SuitPay] webhook WhatsApp',
      error instanceof Error ? error.message : 'error',
    )
    return Response.json({ ok: false, error: 'proceso' }, { status: 500 }) // pragma: allowlist secret
  }
}
