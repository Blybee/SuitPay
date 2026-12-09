import { describe, expect, it } from 'vitest'
import { agruparAvisos, cruzarRce } from '#/domain/sire/cruce.ts'
import { clasificarTextoRce, parsearLineaRce } from '#/domain/sire/rce.ts'

function lineaRce(): string {
  const campos = Array.from({ length: 26 }, () => '')
  campos[0] = '20535643998'
  campos[2] = '202603'
  campos[4] = '02/03/2026'
  campos[6] = '01'
  campos[7] = 'F001'
  campos[9] = '88'
  campos[11] = '6'
  campos[12] = '20100070970'
  campos[13] = 'PROVEEDOR EJEMPLO S.A.C.'
  campos[14] = '100.00'
  campos[15] = '18.00'
  campos[16] = '20.00'
  campos[17] = '3.60'
  campos[20] = '50.00'
  campos[22] = '0.50'
  campos[24] = '142.10'
  campos[25] = 'PEN'
  return campos.join('|')
}

describe('propuesta RCE', () => {
  it('suma las tres destinaciones y no el valor no gravado', () => {
    const fila = parsearLineaRce(lineaRce(), 1)
    expect(fila.baseCentimos).toBe(12_000)
    expect(fila.igvCentimos).toBe(2_160)
    expect(fila.icbperCentimos).toBe(50)
    expect(fila.totalCentimos).toBe(14_210)
    expect(fila.numero).toBe('88')
    expect(fila.numeroDocumentoProveedor).toBe('20100070970')
  })

  it('conserva las filas válidas y anota la que no se puede leer', () => {
    const texto = `${lineaRce()}\nesto-no-es-una-fila\n`
    const { filas, rechazadas } = clasificarTextoRce(texto)
    expect(filas).toHaveLength(1)
    expect(filas[0]?.numero).toBe('88')
    expect(rechazadas).toHaveLength(1)
    expect(rechazadas[0]?.linea).toBe(2)
    expect(rechazadas[0]?.motivo).toContain('se esperaban al menos 25 campos')
  })

  it('avisa que la factura no está en SuitPay y que el proveedor no cuadra', () => {
    const fila = parsearLineaRce(lineaRce(), 1)
    const avisos = cruzarRce({
      periodo: '2026-03',
      propuesta: [fila],
      proveedores: [
        {
          numeroDocumento: '20100070970',
          razonSocial: 'OTRO NOMBRE S.A.C.',
          tipoDocumento: '1',
        },
      ],
    })
    expect(avisos.map((aviso) => aviso.codigo)).toEqual([
      'solo_sunat',
      'razon_social',
      'tipo_documento',
    ])
    expect(avisos[0]?.texto).toContain('está en SUNAT y no en SuitPay')
    expect(avisos[1]?.texto).toContain('PROVEEDOR EJEMPLO S.A.C.')
    expect(avisos[1]?.texto).toContain('OTRO NOMBRE S.A.C.')
  })

  it('junta la factura ausente y el proveedor ausente en una fila', () => {
    const fila = parsearLineaRce(lineaRce(), 1)
    const avisos = cruzarRce({
      periodo: '2026-03',
      propuesta: [fila],
      proveedores: [],
    })
    expect(avisos.map((aviso) => aviso.codigo)).toEqual([
      'solo_sunat',
      'proveedor_ausente',
    ])
    const visibles = agruparAvisos(avisos)
    expect(visibles).toHaveLength(1)
    expect(visibles[0]?.cuenta).toBe(2)
    expect(visibles[0]?.suitpay).toBe('Proveedor no registrado')
    expect(visibles[0]?.documento).toBe('20100070970')
    expect(visibles[0]?.nombreTercero).toBe('PROVEEDOR EJEMPLO S.A.C.')
  })
})
