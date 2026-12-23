export interface ProgresoSaloOcr {
  readonly status?: string
  readonly progress?: number
}

interface LectorSalo {
  load: () => Promise<void>
  read: (input: Blob) => Promise<{ text?: string }>
}

type ConstructorSalo = new (options: {
  size: 'small'
  onProgress?: (info: ProgresoSaloOcr) => void
}) => LectorSalo

let lector: LectorSalo | null = null
let carga: Promise<LectorSalo> | null = null

export function saloOcrListo(): boolean {
  return lector != null
}

async function cargarSaloOcr(): Promise<LectorSalo> {
  if (lector) return lector
  if (!carga) {
    carga = (async () => {
      // Alias de Vite: el typecheck no entra a las fuentes .ts de runonweb,
      // y el navegador sí recibe el módulo resuelto.
      const mod = (await import('suitpay-runonweb-ocr')) as {
        OCR: ConstructorSalo
      }
      const creado = new mod.OCR({ size: 'small' })
      await creado.load()
      lector = creado
      return creado
    })().catch((error: unknown) => {
      carga = null
      lector = null
      throw error
    })
  }
  return carga
}

export async function leerConSaloOcr(blob: Blob): Promise<string> {
  const ocr = await cargarSaloOcr()
  const resultado = await ocr.read(blob)
  return typeof resultado.text === 'string' ? resultado.text : ''
}
