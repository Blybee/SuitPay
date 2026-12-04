import { describe, expect, it } from 'vitest'
import { idDeSerieNotaVenta, SERIE_NOTA_VENTA } from '../../../src/domain/locales/mapa.ts'
import type { Local } from '../../../src/domain/locales/mapa.ts'
import { emitirComprobante } from '../../../src/server/emision/emitir.ts'
import { montarEscenario, peticion } from './ayudas-emision.ts'

function sembrarNota(
  almacen: ReturnType<typeof montarEscenario>['almacen'],
  local: Local,
  ultimoNumero: number,
): void {
  almacen.sembrarSerie({
    id: idDeSerieNotaVenta(local),
    serie: SERIE_NOTA_VENTA[local],
    tipoDocumento: 'nota_venta',
    vendedorId: local,
    numeroInicial: 1,
    ultimoNumero,
    ultimoNumeroConfirmado: ultimoNumero,
    activa: true,
  })
}

describe('nota de venta por local', () => {
  it('Lampa y Paruro no comparten correlativo ni el contador histórico', async () => {
    const { almacen, contexto, proveedor } = montarEscenario({
      series: ['nota_venta'],
    })
    sembrarNota(almacen, 'lampa', 4)
    sembrarNota(almacen, 'paruro', 9)

    const lampa = await emitirComprobante(
      { ...contexto, vendedorId: 'vendedor-lampa', local: 'lampa' },
      peticion({ tipoDocumento: 'nota_venta' }),
    )
    const paruro = await emitirComprobante(
      { ...contexto, vendedorId: 'vendedor-paruro', local: 'paruro' },
      peticion({ tipoDocumento: 'nota_venta' }),
    )
    const otraDeLampa = await emitirComprobante(
      { ...contexto, vendedorId: 'vendedor-lampa', local: 'lampa' },
      peticion({ tipoDocumento: 'nota_venta' }),
    )

    expect(lampa.serie).toBe('NVL')
    expect(lampa.numero).toBe(5)
    expect(paruro.serie).toBe('NVP')
    expect(paruro.numero).toBe(10)
    expect(otraDeLampa.serie).toBe('NVL')
    expect(otraDeLampa.numero).toBe(6)
    expect(proveedor.llamadasA('emitir')).toBe(0)

    expect((await almacen.leerSerie('lampa__nota_venta'))?.ultimoNumero).toBe(6)
    expect(
      (await almacen.leerSerie('lampa__nota_venta'))?.ultimoNumeroConfirmado,
    ).toBe(6)
    expect((await almacen.leerSerie('paruro__nota_venta'))?.ultimoNumero).toBe(
      10,
    )
    expect(
      (await almacen.leerSerie('compartida__nota_venta'))?.ultimoNumero,
    ).toBe(0)
    expect((await almacen.leerComprobante(lampa.comprobanteId))?.serie).toBe(
      'NVL',
    )
    expect((await almacen.leerComprobante(lampa.comprobanteId))?.local).toBe(
      'lampa',
    )
    expect((await almacen.leerComprobante(paruro.comprobanteId))?.serie).toBe(
      'NVP',
    )
    expect((await almacen.leerComprobante(paruro.comprobanteId))?.local).toBe(
      'paruro',
    )
  })
})
