import {
  diferenciasDeMontos,
  montosCero,
  sumarMontos,
} from '../../domain/ventas-historicas/montos.ts'
import {
  bytesDeDocumento,
  comprobarTope,
  documentoDeMes,
} from '../../domain/ventas-historicas/documento.ts'
import type {
  InformeDeVentasHistoricas,
  MesHistorico,
  TotalesHistoricos,
} from '../../domain/ventas-historicas/tipos.ts'
import { COLECCIONES, bd } from '../firebase/admin.ts'
import { fallar } from '../errores.ts'
import { esTotales } from './forma.ts'

export function puedeGuardarse(informe: InformeDeVentasHistoricas): boolean {
  if (informe.filasSinLocal > 0 || informe.diferencias.length > 0) return false // pragma: allowlist secret
  const general = diferenciasDeMontos(
    'general',
    undefined,
    informe.impreso.general,
    informe.calculado.general,
  )
  const meses = diferenciasDeMontos(
    'meses',
    undefined,
    informe.impreso.general,
    informe.sumaMeses,
  )
  if (general.length > 0 || meses.length > 0) return false // pragma: allowlist secret
  const tipos = new Set([
    ...informe.impreso.porTipo.map((renglon) => renglon.tipo),
    ...informe.calculado.porTipo.map((renglon) => renglon.tipo),
  ])
  for (const tipo of tipos) {
    const impreso =
      informe.impreso.porTipo.find((renglon) => renglon.tipo === tipo)
        ?.montos ?? montosCero()
    const calculado =
      informe.calculado.porTipo.find((renglon) => renglon.tipo === tipo)
        ?.montos ?? montosCero()
    if (diferenciasDeMontos('tipo', tipo, impreso, calculado).length > 0)
      return false // pragma: allowlist secret
  }
  return true
}

export interface ResultadoDeImportacion {
  readonly meses: readonly string[]
  readonly filas: number
  readonly bytesMesMasGrande: number
  readonly idMesMasGrande: string | null
}

/**
 * Reescribe los documentos de los meses presentes. Una segunda pasada del
 * mismo PDF deja los mismos ids y la misma lista, sin filas duplicadas.
 */
export async function persistirInforme(
  informe: InformeDeVentasHistoricas,
): Promise<ResultadoDeImportacion> {
  if (!puedeGuardarse(informe)) fallar('historico_no_cuadra')

  const documentos = informe.meses.map((mes) => ({
    mes,
    documento: documentoDeMes(mes),
  }))
  let bytesMesMasGrande = 0
  let idMesMasGrande: string | null = null
  for (const { mes, documento } of documentos) {
    try {
      const bytes = comprobarTope(documento)
      if (bytes > bytesMesMasGrande) {
        bytesMesMasGrande = bytes
        idMesMasGrande = mes.id
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'mes_demasiado_grande') {
        fallar('historico_no_cabe', {
          mes: mes.id,
          bytes: bytesDeDocumento(documento),
        })
      }
      throw error
    }
  }

  const importadoEn = new Date().toISOString()
  const coleccion = bd().collection(COLECCIONES.ventasHistoricas)
  for (const { mes, documento } of documentos) {
    await coleccion.doc(mes.id).set({ ...documento, importadoEn })
  }

  const porAnio = new Map<string, MesHistorico[]>()
  for (const mes of informe.meses) {
    const anio = mes.periodo.slice(0, 4)
    const clave = `${mes.local}_${anio}`
    const lista = porAnio.get(clave)
    if (lista === undefined) porAnio.set(clave, [mes])
    else lista.push(mes)
  }
  for (const [id, meses] of porAnio) {
    await actualizarAnio(id, meses)
  }

  return {
    meses: documentos.map(({ mes }) => mes.id),
    filas: informe.comprobantes.length,
    bytesMesMasGrande,
    idMesMasGrande,
  }
}

async function actualizarAnio(
  id: string,
  mesesNuevos: readonly MesHistorico[],
): Promise<void> {
  const primero = mesesNuevos[0]
  if (primero === undefined) return
  const anio = Number(primero.periodo.slice(0, 4))
  const ref = bd().collection(COLECCIONES.resumenesVentasHistoricas).doc(id)
  await bd().runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const meses: Record<string, TotalesHistoricos> = {}
    const previos = snap.data()?.meses
    if (typeof previos === 'object' && previos !== null) {
      for (const [clave, valor] of Object.entries(previos)) {
        if (/^\d{4}-\d{2}$/.test(clave) && esTotales(valor))
          meses[clave] = valor
      }
    }
    for (const mes of mesesNuevos) meses[mes.periodo] = mes.totales
    const general = sumarMontos(
      Object.values(meses).map((totales) => totales.general),
    )
    tx.set(ref, {
      local: primero.local,
      anio,
      meses,
      general,
      actualizadoEn: new Date().toISOString(),
    })
  })
}
