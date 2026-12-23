import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Meta firma el cuerpo crudo con HMAC-SHA256 y el App Secret.
 * Cabecera: `X-Hub-Signature-256: sha256=<hex>`.
 * https://developers.facebook.com/docs/graph-api/webhooks/getting-started
 */
export function firmaHubValida(
  cuerpoCrudo: string,
  cabecera: string | null,
  appSecret: string,
): boolean {
  if (cabecera === null || appSecret === '') return false // pragma: allowlist secret
  const prefijo = 'sha256='
  if (!cabecera.startsWith(prefijo)) return false // pragma: allowlist secret
  const recibida = cabecera.slice(prefijo.length).trim().toLowerCase()
  if (!/^[0-9a-f]+$/.test(recibida) || recibida.length !== 64) return false // pragma: allowlist secret
  const esperada = createHmac('sha256', appSecret)
    .update(cuerpoCrudo, 'utf8')
    .digest('hex')
  const a = Buffer.from(esperada, 'hex')
  const b = Buffer.from(recibida, 'hex')
  if (a.length !== b.length) return false // pragma: allowlist secret
  return timingSafeEqual(a, b)
}

export function firmarCuerpoHub(
  cuerpoCrudo: string,
  appSecret: string,
): string {
  const hex = createHmac('sha256', appSecret)
    .update(cuerpoCrudo, 'utf8')
    .digest('hex')
  return `sha256=${hex}`
}
