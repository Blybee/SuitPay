import { describe, expect, it } from 'vitest'
import { leerTextoConVision } from '../../../src/server/escaner/vision.ts'
import { esErrorDeSuitPay } from '../../../src/server/errores.ts'

describe('OCR Vision', () => {
  it('un HTTP 403 de Vision no finge un texto vacío usable', async () => {
    await expect(
      leerTextoConVision('gs://demo/scanner/u/1.jpg', {
        obtenerToken: async () => 'token-de-prueba',
        fetchFn: async () => new Response('no', { status: 403 }),
      }),
    ).rejects.toSatisfy(
      (error: unknown) =>
        esErrorDeSuitPay(error) && error.codigo === 'servicio_no_disponible',
    )
  })

  it('devuelve el texto de fullTextAnnotation y no un campo inventado', async () => {
    const texto = await leerTextoConVision('gs://demo/scanner/u/1.jpg', {
      obtenerToken: async () => 'token-de-prueba',
      fetchFn: async () =>
        Response.json({
          responses: [{ fullTextAnnotation: { text: 'Yapeaste S/ 11.00' } }],
        }),
    })
    expect(texto).toBe('Yapeaste S/ 11.00')
  })
})
