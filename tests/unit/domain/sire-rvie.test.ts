import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  codigoIdentidadSunat,
  TIPO_IDENTIDAD_SUNAT,
} from '#/domain/sire/catalogos.ts'
import { cruzarRvie } from '#/domain/sire/cruce.ts'
import { centimosDeMontoSunat, solesEnPantalla } from '#/domain/sire/montos.ts'
import { lineaRvieDeComprobante, parsearTextoRvie } from '#/domain/sire/rvie.ts'
import type { ComprobanteParaRvie } from '#/domain/sire/rvie.ts'

const DESGLOSE_NO_ES_DIECIOCHO = {
  baseImponibleCentimos: 8_000,
  igvCentimos: 1_000,
  exoneradoCentimos: 0,
  inafectoCentimos: 0,
  icbperCentimos: 0,
  totalCentimos: 9_000,
}

function comprobante(
  cambios: Partial<ComprobanteParaRvie> = {},
): ComprobanteParaRvie {
  return {
    rucEmisor: '20535643998',
    razonSocialEmisor: 'Distribuidora Salomon Pacifico S.A.C.',
    periodo: '202603',
    tipo: 'factura',
    serie: 'F001',
    numero: 15,
    fechaEmision: '15/03/2026',
    tipoDocumentoCliente: 'RUC',
    numeroDocumentoCliente: '20100070970',
    nombreCliente: 'CLIENTE EJEMPLO',
    eventual: false, // pragma: allowlist secret
    desglose: DESGLOSE_NO_ES_DIECIOCHO,
    anulado: false, // pragma: allowlist secret
    ...cambios,
  }
}

describe('archivo RVIE', () => {
  it('escribe los campos 1 a 33 y deja fuera los palotes de uso libre', () => {
    const campos = lineaRvieDeComprobante(comprobante()).split('|')
    expect(campos).toHaveLength(33)
    expect(campos[0]).toBe('20535643998')
    expect(campos[3]).toBe('')
    expect(campos[6]).toBe('01')
    expect(campos[10]).toBe(TIPO_IDENTIDAD_SUNAT.ruc)
    expect(campos[14]).toBe('80.00')
    expect(campos[16]).toBe('10.00')
    expect(campos[25]).toBe('90.00')
    expect(campos[26]).toBe('PEN')
    expect(campos[32]).toBe('')
  })

  it('conserva el documento de una boleta electrónica menor a 700 soles', () => {
    const campos = lineaRvieDeComprobante(
      comprobante({
        tipo: 'boleta',
        serie: 'B001',
        numero: 4,
        tipoDocumentoCliente: 'DNI',
        numeroDocumentoCliente: '45678901',
        nombreCliente: 'PEREZ ANA',
        eventual: false, // pragma: allowlist secret
        desglose: { ...DESGLOSE_NO_ES_DIECIOCHO, totalCentimos: 5_000 },
      }),
    ).split('|')
    expect(campos[6]).toBe('03')
    expect(campos[10]).toBe('1')
    expect(campos[11]).toBe('45678901')
    expect(campos[12]).toBe('PEREZ ANA')
  })

  it('no vuelca el relleno CLIENTE VARIOS como nombre', () => {
    const campos = lineaRvieDeComprobante(
      comprobante({
        tipoDocumentoCliente: 'SIN_DOCUMENTO',
        numeroDocumentoCliente: '00000000',
        nombreCliente: 'CLIENTE VARIOS',
        eventual: true,
      }),
    ).split('|')
    expect(campos[10]).toBe('0')
    expect(campos[11]).toBe('00000000')
    expect(campos[12]).toBe('')
  })

  it('lee la propuesta de ejemplo en las columnas del anexo', () => {
    const texto = readFileSync('tests/fixtures/sire/rvie-ejemplo.txt', 'utf8')
    const filas = parsearTextoRvie(texto)
    expect(filas).toHaveLength(2)
    expect(filas[0]?.baseCentimos).toBe(10_000)
    expect(filas[0]?.igvCentimos).toBe(1_900)
    expect(filas[0]?.totalCentimos).toBe(11_900)
    expect(filas[0]?.car).toBe('')
    expect(filas[1]?.serie).toBe('B001')
    expect(filas[1]?.numero).toBe('9')
  })

  it('convierte importes sin perder el céntimo', () => {
    expect(centimosDeMontoSunat('118.10')).toBe(11_810)
    expect(centimosDeMontoSunat('118.5')).toBe(11_850)
    expect(centimosDeMontoSunat('-1.00')).toBe(-100)
  })

  it('agrupa los miles en pantalla sin usar coma flotante', () => {
    expect(solesEnPantalla(11_810)).toBe('S/\u00a0118.10')
    expect(solesEnPantalla(10_030_000)).toBe('S/\u00a0100,300.00')
    expect(solesEnPantalla(-100)).toBe('-S/\u00a01.00')
  })
})

describe('cruce RVIE', () => {
  it('explica el IGV distinto y lo que está solo en un lado', () => {
    const propuesta = parsearTextoRvie(
      readFileSync('tests/fixtures/sire/rvie-ejemplo.txt', 'utf8'),
    )
    const avisos = cruzarRvie({
      periodo: '2026-03',
      propuesta,
      locales: [
        {
          tipoComprobante: '01',
          serie: 'F001',
          numero: '15',
          fecha: '2026-03-15',
          documento: '20100070970',
          baseCentimos: 10_000,
          igvCentimos: 1_800,
          totalCentimos: 11_800,
          anulado: false, // pragma: allowlist secret
        },
        {
          tipoComprobante: '03',
          serie: 'B001',
          numero: '3',
          fecha: '2026-03-10',
          documento: '',
          baseCentimos: 4_237,
          igvCentimos: 763,
          totalCentimos: 5_000,
          anulado: false, // pragma: allowlist secret
        },
      ],
    })
    const textos = avisos.map((aviso) => aviso.texto)
    expect(textos).toContain('IGV distinto: SUNAT S/ 19.00, SuitPay S/ 18.00.')
    expect(textos).toContain(
      'Total distinto: SUNAT S/ 119.00, SuitPay S/ 118.00.',
    )
    expect(textos).toContain('B001-9 está en SUNAT y no en SuitPay.')
    expect(textos).toContain(
      'B001-3 está en SuitPay y no en la propuesta de SUNAT.',
    )
    const igv = avisos.find((aviso) => aviso.codigo === 'igv')
    expect(igv?.serie).toBe('F001')
    expect(igv?.numero).toBe('15')
    expect(igv?.sunat).toBe('S/\u00a019.00')
    expect(igv?.suitpay).toBe('S/\u00a018.00')
    expect(igv?.diferencia).toBe('S/\u00a01.00')
    expect(avisos.some((aviso) => aviso.codigo === 'base')).toBe(false) // pragma: allowlist secret
  })
})

describe('catálogo SUNAT', () => {
  it('no usa la numeración del proveedor de emisión', () => {
    expect(codigoIdentidadSunat('RUC')).toBe('6')
    expect(codigoIdentidadSunat('DNI')).toBe('1')
    expect(codigoIdentidadSunat('CE')).toBe('4')
    expect(codigoIdentidadSunat('SIN_DOCUMENTO')).toBe('0')
  })
})
