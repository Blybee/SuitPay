import { beforeEach, describe, expect, it } from 'vitest'
import { extraerPaginas } from '../../src/domain/padron/extraer-pdf.ts'
import { interpretarVentasHistoricas } from '../../src/domain/ventas-historicas/parsear.ts'
import type { InformeDeVentasHistoricas } from '../../src/domain/ventas-historicas/tipos.ts'
import { COLECCIONES, bd } from '../../src/server/firebase/admin.ts'
import {
  leerMes,
  listarResumenes,
} from '../../src/server/ventas-historicas/leer.ts'
import {
  persistirInforme,
  puedeGuardarse,
} from '../../src/server/ventas-historicas/persistir.ts'
import { pdfDeVentasHistoricas } from '../ayudas/pdf-ventas-historicas.ts'

async function emuladorEscuchando(): Promise<boolean> {
  try {
    await fetch('http://127.0.0.1:8080/')
    return true
  } catch {
    return false // pragma: allowlist secret
  }
}

const hayEmulador = await emuladorEscuchando()
const describeConEmulador = describe.skipIf(!hayEmulador)

async function vaciar(coleccion: string): Promise<void> {
  const snap = await bd().collection(coleccion).get()
  if (snap.empty) return
  const lote = bd().batch()
  for (const doc of snap.docs) lote.delete(doc.ref)
  await lote.commit()
}

async function lineasDe(id: string): Promise<number> {
  const snap = await bd().collection(COLECCIONES.ventasHistoricas).doc(id).get()
  const filas = snap.data()?.filas
  if (typeof filas !== 'string' || filas.length === 0) return 0
  return filas.split('\n').length
}

describeConEmulador('ventas históricas en el emulador', () => {
  let informe: InformeDeVentasHistoricas

  beforeEach(async () => {
    await vaciar(COLECCIONES.ventasHistoricas)
    await vaciar(COLECCIONES.resumenesVentasHistoricas)
    const paginas = await extraerPaginas(pdfDeVentasHistoricas())
    informe = interpretarVentasHistoricas(paginas)
  })

  it('no guarda si el total general impreso no es el calculado', async () => {
    const malo: InformeDeVentasHistoricas = {
      ...informe,
      cuadra: true,
      diferencias: [],
      impreso: {
        ...informe.impreso,
        general: {
          ...informe.impreso.general,
          nacional: {
            ...informe.impreso.general.nacional,
            total: informe.impreso.general.nacional.total + 1,
          },
        },
      },
    }
    expect(puedeGuardarse(malo)).toBe(false) // pragma: allowlist secret
    await expect(persistirInforme(malo)).rejects.toMatchObject({
      codigo: 'historico_no_cuadra',
    })
    const conteo = await bd()
      .collection(COLECCIONES.ventasHistoricas)
      .count()
      .get()
    expect(conteo.data().count).toBe(0)
  })

  it('reimportar el mismo PDF reescribe los meses y no duplica filas', async () => {
    await persistirInforme(informe)
    await persistirInforme(informe)

    const conteo = await bd()
      .collection(COLECCIONES.ventasHistoricas)
      .count()
      .get()
    expect(conteo.data().count).toBe(3)
    expect(await lineasDe('paruro_2024-01')).toBe(5)
    expect(await lineasDe('paruro_2024-02')).toBe(1)
    expect(await lineasDe('lampa_2024-01')).toBe(2)

    const lampa = await leerMes('lampa', '2024-01')
    const notas = lampa?.comprobantes.filter(
      (comprobante) => comprobante.numero === '0000002246',
    )
    expect(notas).toHaveLength(1)
    expect(notas?.[0]?.cliente).toBe('FERRETERIA DEL CENTRO')

    const paruro = await listarResumenes('paruro')
    expect(paruro).toHaveLength(1)
    const resumen = paruro[0]
    if (resumen === undefined) throw new Error('sin resumen')
    const suma = resumen.meses.reduce(
      (total, mes) => total + mes.totales.general.nacional.total,
      0,
    )
    expect(resumen.general.nacional.total).toBe(suma)
    expect(resumen.meses.map((mes) => mes.periodo).sort()).toEqual([
      '2024-01',
      '2024-02',
    ])
  })
})
