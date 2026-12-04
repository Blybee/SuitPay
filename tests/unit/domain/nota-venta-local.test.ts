import { describe, expect, it } from 'vitest'
import {
  idDeSerie,
  idDeSerieConfirmada,
  serieEsValida,
} from '../../../src/domain/documentos/tipos.ts'
import { idDeSerieNotaVenta } from '../../../src/domain/locales/mapa.ts'

describe('serie de nota de venta por local', () => {
  it('NVL confirma el contador de Lampa y la serie vacía el histórico', () => {
    expect(idDeSerie('vendedor-lampa', 'nota_venta')).toBe(
      'compartida__nota_venta',
    )
    expect(idDeSerieNotaVenta('lampa')).not.toBe(idDeSerieNotaVenta('paruro'))
    expect(idDeSerieConfirmada('vendedor-lampa', 'nota_venta', 'NVL')).toBe(
      'lampa__nota_venta',
    )
    expect(idDeSerieConfirmada('vendedor-paruro', 'nota_venta', 'NVP')).toBe(
      'paruro__nota_venta',
    )
    expect(idDeSerieConfirmada('vendedor-lampa', 'nota_venta', '')).toBe(
      'compartida__nota_venta',
    )
  })

  it('acepta NVL y NVP y rechaza una serie de boleta', () => {
    expect(serieEsValida('nota_venta', 'NVL')).toBe(true)
    expect(serieEsValida('nota_venta', 'NVP')).toBe(true)
    expect(serieEsValida('nota_venta', '')).toBe(true)
    expect(serieEsValida('nota_venta', 'B001')).not.toBe(true)
  })
})
