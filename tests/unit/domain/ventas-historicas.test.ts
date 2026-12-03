import { beforeAll, describe, expect, it } from 'vitest'
import { extraerPaginas } from '../../../src/domain/padron/extraer-pdf.ts'
import {
  bytesDeDocumento,
  comprobantesDeDocumento,
  documentoDeMes,
  mesesDe,
} from '../../../src/domain/ventas-historicas/documento.ts'
import { centimosDeMontoImpreso } from '../../../src/domain/ventas-historicas/montos.ts'
import { interpretarVentasHistoricas } from '../../../src/domain/ventas-historicas/parsear.ts'
import type { InformeDeVentasHistoricas } from '../../../src/domain/ventas-historicas/tipos.ts'
import { pdfDeVentasHistoricas } from '../../ayudas/pdf-ventas-historicas.ts'

let informe: InformeDeVentasHistoricas

beforeAll(async () => {
  const paginas = await extraerPaginas(pdfDeVentasHistoricas())
  informe = interpretarVentasHistoricas(paginas)
})

function fila(numero: string) {
  const encontrada = informe.comprobantes.find(
    (comprobante) => comprobante.numero === numero,
  )
  if (encontrada === undefined) {
    throw new Error(`falta el comprobante ${numero}`)
  }
  return encontrada
}

describe('montos impresos con miles separados por espacio', () => {
  it('lee 1 026.53 como 102653 céntimos y no como 1', () => {
    expect(centimosDeMontoImpreso('1 026.53')).toBe(102_653)
    expect(centimosDeMontoImpreso('3 240 871.55')).toBe(324_087_155)
    expect(centimosDeMontoImpreso('-25 172.24')).toBe(-2_517_224)
  })
})

describe('resumen ficticio con la forma del PDF original', () => {
  it('cuadra cada tipo, el total general y la suma de los meses', () => {
    expect(informe.diferencias).toEqual([])
    expect(informe.filasSinLocal).toBe(0)
    expect(informe.cuadra).toBe(true)
    expect(informe.calculado.general.nacional.total).toBe(379_591_629)
    expect(informe.impreso.general.nacional.total).toBe(379_591_629)
    expect(informe.sumaMeses.nacional.total).toBe(379_591_629)
    expect(informe.impreso.general.extranjera).toEqual({
      valor: 2_297,
      igv: 413,
      total: 2_710,
    })
  })

  it('pega el nombre partido a la fila anterior, también tras el salto de página', () => {
    expect(fila('0000007322').cliente).toBe('DISTRIBUIDORA LOS ANDES S.A.C.')
    expect(fila('0000000555').cliente).toBe('IMPORTACIONES PACIFICO')
    expect(fila('0000002246').cliente).toBe('FERRETERIA DEL CENTRO')
    expect(fila('0000001001').cliente).toBe('ANULADO')
  })

  it('parte la serie con espacio y la nota de venta sin serie', () => {
    expect(fila('0000002246')).toMatchObject({
      serie: '001',
      tipo: 'NVL',
      local: 'lampa',
      fecha: '2024-01-16',
    })
    expect(fila('0000017632')).toMatchObject({
      serie: '',
      tipo: 'NVP',
      local: 'paruro',
      numero: '0000017632',
    })
  })

  it('no toma el local de la dirección del encabezado', () => {
    expect(informe.localDelArchivo).toBe('paruro')
    expect(fila('0000007006')).toMatchObject({
      serie: '0001',
      tipo: 'C/B',
      local: 'paruro',
    })
    expect(fila('0000007322').local).toBe('paruro')
    expect(fila('0000000555').local).toBe('lampa')
    expect(fila('0000008008').local).toBe('paruro')
  })

  it('guarda el anulado en cero y la nota de crédito en negativo', () => {
    expect(fila('0000001001')).toMatchObject({
      estado: 'anulado',
      montos: {
        nacional: { valor: 0, igv: 0, total: 0 },
        extranjera: { valor: 0, igv: 0, total: 0 },
      },
    })
    expect(fila('0000000091').montos.nacional).toEqual({
      valor: -2_517_224,
      igv: -453_100,
      total: -2_970_324,
    })
  })

  it('no cuela la fila solo en moneda extranjera como soles', () => {
    expect(fila('0000000555').montos).toEqual({
      nacional: { valor: 0, igv: 0, total: 0 },
      extranjera: { valor: 2_297, igv: 413, total: 2_710 },
    })
    expect(fila('0000008008').montos.nacional.valor).toBe(324_087_155)
  })

  it('el mes más cargado del fixture cabe holgado y el documento se puede leer de vuelta', () => {
    const mayor = informe.meses
      .map((mes) => documentoDeMes(mes))
      .sort((a, b) => bytesDeDocumento(b) - bytesDeDocumento(a))[0]
    if (mayor === undefined) throw new Error('sin meses')
    expect(bytesDeDocumento(mayor)).toBeLessThan(20_000)
    const leidos = comprobantesDeDocumento(mayor)
    expect(leidos.map((comprobante) => comprobante.numero).sort()).toEqual(
      mayor.filas
        .split('\n')
        .map((linea) => linea.split('|')[3])
        .sort(),
    )
    expect(
      leidos.reduce(
        (suma, comprobante) => suma + comprobante.montos.nacional.total,
        0,
      ),
    ).toBe(mayor.totales.general.nacional.total)
  })

  it('seis mil comprobantes de un mes de Paruro quedan muy por debajo de 1 MB', () => {
    const nombres = Array.from(
      { length: 800 },
      (_, indice) =>
        `FERRETERIA FICTICIA ${String(indice).padStart(3, '0')} S.A.C.`,
    )
    const comprobantes = Array.from({ length: 6_000 }, (_, indice) => ({
      fecha: '2024-03-15',
      local: 'paruro' as const,
      tipo: 'F/V01',
      serie: 'B003',
      numero: String(indice + 1).padStart(10, '0'),
      cliente: nombres[indice % nombres.length] ?? 'X',
      estado: 'emitido' as const,
      montos: {
        nacional: { valor: 102_653, igv: 18_477, total: 121_130 },
        extranjera: { valor: 0, igv: 0, total: 0 },
      },
    }))
    const mes = mesesDe(comprobantes)[0]
    if (mes === undefined) throw new Error('sin mes')
    const documento = documentoDeMes(mes)
    const total = bytesDeDocumento(documento)
    const filas = new TextEncoder().encode(documento.filas).length
    expect(documento.clientes).toHaveLength(800)
    expect(filas).toBeGreaterThan(200_000)
    expect(total - filas).toBeLessThan(80_000)
    expect(total).toBeLessThan(700_000)
  })
})
