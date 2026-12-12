/**
 * ZIP de un solo TXT, método STORE.
 *
 * El navegador del modo demo y el servidor del export real usan el mismo
 * empaquetado. La lectura de un ZIP comprimido sigue en el servidor: aquí
 * no entra `node:zlib`.
 */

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
