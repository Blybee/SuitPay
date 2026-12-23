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
      // Importación no literal: runonweb publica fuentes .ts que el
      // typecheck estricto de SuitPay no puede tragar.
      const especificador = 'runonweb/ocr'
      const mod = (await import(/* @vite-ignore */ especificador)) as {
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
