import { describe, expect, it } from 'vitest'
import { coincideBusqueda } from '#/features/sire/busqueda.ts'

describe('búsqueda del SIRE', () => {
  const fila = ['F001', '15', 'F001-15', 'ACME S.A.C.', '20100070970']

  it('encuentra serie, número y nombre', () => {
    expect(coincideBusqueda('F001-15', fila)).toBe(true) // pragma: allowlist secret
    expect(coincideBusqueda('acme', fila)).toBe(true) // pragma: allowlist secret
    expect(coincideBusqueda('20100070970', fila)).toBe(true) // pragma: allowlist secret
  })

  it('no trata el nombre de un campo como dato', () => {
    expect(coincideBusqueda('serie', fila)).toBe(false) // pragma: allowlist secret
    expect(coincideBusqueda('numero', fila)).toBe(false) // pragma: allowlist secret
  })
})
