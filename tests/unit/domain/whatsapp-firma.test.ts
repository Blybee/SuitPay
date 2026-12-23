import { describe, expect, it } from 'vitest'
import { firmaHubValida, firmarCuerpoHub } from '#/domain/whatsapp/firma.ts'

describe('firma X-Hub-Signature-256', () => {
  const secreto = 'secreto-de-prueba-no-real'
  const cuerpo = '{"object":"whatsapp_business_account"}'

  it('acepta la firma HMAC del cuerpo crudo y rechaza un cuerpo distinto', () => {
    const cabecera = firmarCuerpoHub(cuerpo, secreto)
    expect(firmaHubValida(cuerpo, cabecera, secreto)).toBe(true)
    expect(firmaHubValida(`${cuerpo} `, cabecera, secreto)).toBe(false) // pragma: allowlist secret
  })

  it('rechaza cabecera ausente, prefijo incorrecto o secreto distinto', () => {
    const cabecera = firmarCuerpoHub(cuerpo, secreto)
    expect(firmaHubValida(cuerpo, null, secreto)).toBe(false) // pragma: allowlist secret
    expect(
      firmaHubValida(cuerpo, cabecera.replace('sha256=', 'sha1='), secreto),
    ).toBe(false) // pragma: allowlist secret
    expect(firmaHubValida(cuerpo, cabecera, 'otro-secreto')).toBe(false) // pragma: allowlist secret
  })
})
