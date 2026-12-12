/**
 * ZIP mínimo, sin dependencia.
 *
 * El export del RVIE es un TXT dentro de un ZIP. La descarga de SUNAT
 * también llega zipeada (manual SIRE, servicio descargar archivo).
 */

import { inflateRawSync } from 'node:zlib'

function crc32(datos: Uint8Array): number {
  let c = ~0
  for (const byte of datos) {
    c ^= byte
    for (let bit = 0; bit < 8; bit++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
    }
  }
  return ~c >>> 0
}

function escribirU16(buffer: Uint8Array, offset: number, valor: number): void {
  buffer[offset] = valor & 0xff
  buffer[offset + 1] = (valor >>> 8) & 0xff
}

function escribirU32(buffer: Uint8Array, offset: number, valor: number): void {
  buffer[offset] = valor & 0xff
  buffer[offset + 1] = (valor >>> 8) & 0xff
  buffer[offset + 2] = (valor >>> 16) & 0xff
  buffer[offset + 3] = (valor >>> 24) & 0xff
}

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

/** Un solo archivo, método STORE. */
export function zipDeTexto(nombre: string, texto: string): Uint8Array {
  const nombreBytes = new TextEncoder().encode(nombre)
  const datos = new TextEncoder().encode(texto)
  const crc = crc32(datos)
  const local = 30 + nombreBytes.length
  const central = 46 + nombreBytes.length
  const buffer = new Uint8Array(local + datos.length + central + 22)

  escribirU32(buffer, 0, 0x04034b50)
  escribirU16(buffer, 4, 20)
  escribirU32(buffer, 14, crc)
  escribirU32(buffer, 18, datos.length)
  escribirU32(buffer, 22, datos.length)
  escribirU16(buffer, 26, nombreBytes.length)
  buffer.set(nombreBytes, 30)
  buffer.set(datos, local)

  const centralEn = local + datos.length
  escribirU32(buffer, centralEn, 0x02014b50)
  escribirU16(buffer, centralEn + 4, 20)
  escribirU16(buffer, centralEn + 6, 20)
  escribirU32(buffer, centralEn + 16, crc)
  escribirU32(buffer, centralEn + 20, datos.length)
  escribirU32(buffer, centralEn + 24, datos.length)
  escribirU16(buffer, centralEn + 28, nombreBytes.length)
  buffer.set(nombreBytes, centralEn + 46)

  const fin = centralEn + central
  escribirU32(buffer, fin, 0x06054b50)
  escribirU16(buffer, fin + 8, 1)
  escribirU16(buffer, fin + 10, 1)
  escribirU32(buffer, fin + 12, central)
  escribirU32(buffer, fin + 16, centralEn)
  return buffer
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
