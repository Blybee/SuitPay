import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { obtenerAlmacenamiento } from '../../infra/firebase/cliente.ts'

export type MotorDeEscaneo = 'salo' | 'vision' | 'gemini'

export function rutaDeImagen(
  motor: MotorDeEscaneo,
  uid: string,
  ahoraMs: number,
): string {
  const carpeta =
    motor === 'salo' ? 'scanner-salo' : motor === 'gemini' ? 'scanner-ai' : 'scanner'
  return `${carpeta}/${uid}/${ahoraMs}.jpg`
}

export async function subirImagenDeCobro(
  ruta: string,
  blob: Blob,
): Promise<string> {
  const archivo = ref(obtenerAlmacenamiento(), ruta)
  await uploadBytes(archivo, blob, {
    contentType: blob.type || 'image/jpeg',
  })
  return getDownloadURL(archivo)
}

export async function urlDeImagen(ruta: string): Promise<string> {
  return getDownloadURL(ref(obtenerAlmacenamiento(), ruta))
}
