import { describe, expect, it } from 'vitest'
import { textoDeZip, zipDeTexto } from '#/server/sire/zip.ts'

describe('ZIP del RVIE', () => {
  it('recupera el TXT que se empaquetó', () => {
    const texto = '20535643998|fila\r\n'
    const leido = textoDeZip(
      zipDeTexto('LE205356439982026030014040002OIM2.TXT', texto),
    )
    expect(leido).toBe(texto)
  })
})
