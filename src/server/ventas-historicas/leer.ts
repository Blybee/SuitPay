import { comprobantesDeDocumento } from '../../domain/ventas-historicas/documento.ts'
import type {
  ComprobanteHistorico,
  LocalHistorico,
  TotalesHistoricos,
} from '../../domain/ventas-historicas/tipos.ts'
import { COLECCIONES, bd } from '../firebase/admin.ts'
import { esMontos, esTotales } from './forma.ts'

export interface ResumenDeAnio {
  readonly local: LocalHistorico
  readonly anio: number
  readonly meses: readonly {
    readonly periodo: string
    readonly totales: TotalesHistoricos
  }[]
  readonly general: TotalesHistoricos['general']
}

export interface MesConsultado {
  readonly local: LocalHistorico
  readonly periodo: string
  readonly totales: TotalesHistoricos
  readonly comprobantes: readonly ComprobanteHistorico[]
}

export async function listarResumenes(
  local: LocalHistorico,
): Promise<ResumenDeAnio[]> {
  const snap = await bd()
    .collection(COLECCIONES.resumenesVentasHistoricas)
    .where('local', '==', local)
    .get()
  const resumenes: ResumenDeAnio[] = []
  for (const doc of snap.docs) {
    const datos = doc.data()
    if (datos.local !== local || typeof datos.anio !== 'number') continue
    if (
      !esMontos(datos.general) ||
      typeof datos.meses !== 'object' ||
      datos.meses === null
    ) {
      continue
    }
    const meses: { periodo: string; totales: TotalesHistoricos }[] = []
    for (const [periodo, totales] of Object.entries(datos.meses)) {
      if (!/^\d{4}-\d{2}$/.test(periodo) || !esTotales(totales)) continue
      meses.push({ periodo, totales })
    }
    meses.sort((a, b) => a.periodo.localeCompare(b.periodo))
    resumenes.push({
      local,
      anio: datos.anio,
      meses,
      general: datos.general,
    })
  }
  resumenes.sort((a, b) => b.anio - a.anio)
  return resumenes
}

export async function leerMes(
  local: LocalHistorico,
  periodo: string,
): Promise<MesConsultado | null> {
  const snap = await bd()
    .collection(COLECCIONES.ventasHistoricas)
    .doc(`${local}_${periodo}`)
    .get()
  if (!snap.exists) return null
  const datos = snap.data()
  if (
    datos === undefined ||
    datos.local !== local ||
    datos.periodo !== periodo
  ) {
    return null
  }
  if (!esTotales(datos.totales) || !Array.isArray(datos.clientes)) return null
  if (typeof datos.filas !== 'string') return null
  if (!datos.clientes.every((cliente) => typeof cliente === 'string'))
    return null
  const documento = {
    local,
    periodo,
    clientes: datos.clientes,
    filas: datos.filas,
    totales: datos.totales,
  }
  return {
    local,
    periodo,
    totales: datos.totales,
    comprobantes: comprobantesDeDocumento(documento),
  }
}
