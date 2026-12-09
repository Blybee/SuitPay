import { describe, expect, it } from 'vitest'
import {
  textoDeArchivoSubido,
  textoDeZip,
  zipDeTexto,
} from '#/server/sire/zip.ts'

describe('ZIP del RVIE', () => {
  it('recupera el TXT que se empaquetó', () => {
    const texto = '20535643998|fila\r\n'
    const leido = textoDeZip(
      zipDeTexto('LE205356439982026030014040002OIM2.TXT', texto),
    )
    expect(leido).toBe(texto)
  })

  it('la subida en ZIP devuelve el TXT, no el base64', () => {
    const texto = '20535643998|01|fila de propuesta\n'
    const zipBase64 = Buffer.from(
      zipDeTexto('LE205356439982026030014040002OIM2.TXT', texto),
    ).toString('base64')
    expect(textoDeArchivoSubido({ zipBase64 })).toBe(texto)
    expect(textoDeArchivoSubido({ texto: 'plano' })).toBe('plano')
  })
})
