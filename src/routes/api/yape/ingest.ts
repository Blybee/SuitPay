import { createFileRoute } from '@tanstack/react-router'
import { responderIngestYape } from '../../../server/escaner/yape-ingest.ts'

/**
 * Webhook del listener Android de Yape/BBVA.
 * Contrato: POST /api/yape/ingest
 * Authorization: Bearer <token de 64 hex>
 *
 * No exporta component: este archivo es solo servidor.
 */
export const Route = createFileRoute('/api/yape/ingest')({
  server: {
    handlers: {
      OPTIONS: async ({ request }) => responderIngestYape(request),
      POST: async ({ request }) => responderIngestYape(request),
    },
  },
})
