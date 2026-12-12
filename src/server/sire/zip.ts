/**
 * ZIP mínimo, sin dependencia de un empaquetador.
 *
 * El export del RVIE es un TXT dentro de un ZIP. La descarga de SUNAT
 * también llega zipeada (manual SIRE, servicio descargar archivo).
 * El armado STORE vive en el dominio para que el modo demo genere el mismo
 * archivo en el navegador. Aquí solo se abre el ZIP, comprimido o no.
 */

import { inflateRawSync } from 'node:zlib'
import { zipDeTexto } from '../../domain/sire/zip-texto.ts'

export { zipDeTexto }

function leerU16(buffer: Uint8Array, offset: number): number {
  return (buffer[offset] ?? 0) | ((buffer[offset + 1] ?? 0) << 8)
}

function leerU32(buffer: Uint8Array, offset: number): number {
  return (
    ((buffer[offset] ?? 0) |
      ((buffer[offset + 1] ?? 0) << 8) |
      ((buffer[offset + 2] ?? 0) << 16) |
      ((buffer[offset + 3] ?? 0) << 24)) >>>
    0
  )
}

/**
 * La subida manual manda el TXT plano o el ZIP de SUNAT en base64.
 * El lector de campos no cambia: el ZIP se abre y el TXT sigue igual.
 */
export function textoDeArchivoSubido(entrada: {
  texto?: string
  zipBase64?: string
}): string {
  if (entrada.zipBase64 !== undefined && entrada.zipBase64 !== '') {
    const binario = Uint8Array.from(atob(entrada.zipBase64), (caracter) =>
      caracter.charCodeAt(0),
    )
    return textoDeZip(binario)
  }
  if (entrada.texto !== undefined && entrada.texto !== '') return entrada.texto
  throw new Error('El archivo no trae una propuesta.')
}

export function textoDeZip(bytes: Uint8Array): string {
  let offset = 0
  const partes: string[] = []
  while (offset + 30 <= bytes.length) {
    if (leerU32(bytes, offset) !== 0x04034b50) break
    const metodo = leerU16(bytes, offset + 8)
    const comprimido = leerU32(bytes, offset + 18)
    const nombreLen = leerU16(bytes, offset + 26)
    const extraLen = leerU16(bytes, offset + 28)
    const inicio = offset + 30 + nombreLen + extraLen
    const contenido = bytes.subarray(inicio, inicio + comprimido)
    const plano =
      metodo === 0 ? contenido : new Uint8Array(inflateRawSync(contenido))
    const nombre = new TextDecoder().decode(
      bytes.subarray(offset + 30, offset + 30 + nombreLen),
    )
    if (nombre.toLowerCase().endsWith('.txt')) {
      partes.push(new TextDecoder('latin1').decode(plano))
    }
    offset = inicio + comprimido
  }
  if (partes.length === 0) {
    throw new Error('El ZIP no trae un TXT.')
  }
  return partes.join('\n')
}
