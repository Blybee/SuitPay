import { createFileRoute } from '@tanstack/react-router'
import { responderWebhookWhatsApp } from '../../../server/whatsapp/webhook.ts'

/**
 * Webhook oficial de WhatsApp Cloud API.
 * GET  /api/whatsapp/webhook  verificación hub.*
 * POST /api/whatsapp/webhook  avisos firmados
 */
export const Route = createFileRoute('/api/whatsapp/webhook')({
  server: {
    handlers: {
      GET: async ({ request }) => responderWebhookWhatsApp(request),
      POST: async ({ request }) => responderWebhookWhatsApp(request),
    },
  },
})
