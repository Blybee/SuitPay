import { GoogleAuth } from 'google-auth-library'
import { fallar } from '../errores.ts'

export type LectorVision = (gsUri: string) => Promise<string>

const TIEMPO_VISION_MS = 3000

async function tokenDeAplicacion(): Promise<string> {
  const auth = new GoogleAuth({
    scopes: ['https://www.googleapis.com/auth/cloud-vision'],
  })
  const cliente = await auth.getClient()
  const token = await cliente.getAccessToken()
  const valor = typeof token === 'string' ? token : token.token
  if (!valor) fallar('servicio_no_disponible')
  return valor
}

/**
 * OCR de Google Cloud Vision. El projectId sale del entorno (ADC), nunca
 * de un identificador hardcodeado.
 */
export async function leerTextoConVision(
  gsUri: string,
  deps: {
    readonly fetchFn?: typeof fetch
    readonly obtenerToken?: () => Promise<string>
  } = {},
): Promise<string> {
  const fetchFn = deps.fetchFn ?? fetch
  const token = await (deps.obtenerToken ?? tokenDeAplicacion)()
  const controlador = new AbortController()
  const temporizador = setTimeout(() => controlador.abort(), TIEMPO_VISION_MS)
  try {
    const respuesta = await fetchFn(
      'https://vision.googleapis.com/v1/images:annotate',
      {
        method: 'POST',
        signal: controlador.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              image: { source: { imageUri: gsUri } },
              features: [{ type: 'TEXT_DETECTION' }],
            },
          ],
        }),
      },
    )
    if (!respuesta.ok) {
      console.error('[SuitPay] Vision HTTP', respuesta.status)
      fallar('servicio_no_disponible')
    }
    const json = (await respuesta.json()) as {
      responses?: Array<{
        fullTextAnnotation?: { text?: string }
        error?: { message?: string }
      }>
    }
    const texto = json.responses?.[0]?.fullTextAnnotation?.text
    return typeof texto === 'string' ? texto : ''
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      fallar('servicio_no_disponible')
    }
    throw error
  } finally {
    clearTimeout(temporizador)
  }
}
