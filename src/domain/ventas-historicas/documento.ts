import { sumarMontos } from './montos.ts'
import type {
  ComprobanteHistorico,
  LocalHistorico,
  MesHistorico,
  MontosHistoricos,
  TotalesHistoricos,
} from './tipos.ts'

/** Por debajo de 1 MB con margen. Firestore rechaza el documento al cruzar 1 048 576. */
export const TOPE_BYTES_MES = 900_000

export interface DocumentoDeMes {
  readonly local: LocalHistorico
  readonly periodo: string
  readonly clientes: readonly string[]
  readonly filas: string
  readonly totales: TotalesHistoricos
}

export function totalesDe(
  comprobantes: readonly ComprobanteHistorico[],
): TotalesHistoricos {
  const orden: string[] = []
  const porTipo = new Map<string, MontosHistoricos[]>()
  for (const comprobante of comprobantes) {
    const lista = porTipo.get(comprobante.tipo)
    if (lista === undefined) {
      orden.push(comprobante.tipo)
      porTipo.set(comprobante.tipo, [comprobante.montos])
    } else {
      lista.push(comprobante.montos)
    }
  }
  return {
    general: sumarMontos(comprobantes.map((comprobante) => comprobante.montos)),
    porTipo: orden.map((tipo) => ({
      tipo,
      montos: sumarMontos(porTipo.get(tipo) ?? []),
    })),
  }
}

export function mesesDe(
  comprobantes: readonly ComprobanteHistorico[],
): MesHistorico[] {
  const grupos = new Map<string, ComprobanteHistorico[]>()
  for (const comprobante of comprobantes) {
    const periodo = comprobante.fecha.slice(0, 7)
    const id = `${comprobante.local}_${periodo}`
    const lista = grupos.get(id)
    if (lista === undefined) grupos.set(id, [comprobante])
    else lista.push(comprobante)
  }
  return [...grupos.entries()].map(([id, filas]) => {
    const separador = id.indexOf('_')
    const local = id.slice(0, separador) as LocalHistorico
    const periodo = id.slice(separador + 1)
    return {
      id,
      local,
      periodo,
      comprobantes: filas,
      totales: totalesDe(filas),
    }
  })
}

export function documentoDeMes(mes: MesHistorico): DocumentoDeMes {
  const clientes: string[] = []
  const indice = new Map<string, number>()
  const lineas: string[] = []
  for (const comprobante of mes.comprobantes) {
    let posicion = indice.get(comprobante.cliente)
    if (posicion === undefined) {
      posicion = clientes.length
      clientes.push(comprobante.cliente)
      indice.set(comprobante.cliente, posicion)
    }
    const fecha = comprobante.fecha.replaceAll('-', '')
    const { nacional, extranjera } = comprobante.montos
    lineas.push(
      [
        fecha,
        comprobante.tipo,
        comprobante.serie,
        comprobante.numero,
        String(posicion),
        comprobante.estado === 'anulado' ? '1' : '0',
        String(nacional.valor),
        String(nacional.igv),
        String(nacional.total),
        String(extranjera.valor),
        String(extranjera.igv),
        String(extranjera.total),
      ].join('|'),
    )
  }
  return {
    local: mes.local,
    periodo: mes.periodo,
    clientes,
    filas: lineas.join('\n'),
    totales: mes.totales,
  }
}

export function bytesDeDocumento(documento: DocumentoDeMes): number {
  return new TextEncoder().encode(JSON.stringify(documento)).length
}

export function comprobarTope(documento: DocumentoDeMes): number {
  const bytes = bytesDeDocumento(documento)
  if (bytes > TOPE_BYTES_MES) {
    throw new Error('mes_demasiado_grande')
  }
  return bytes
}

export function comprobantesDeDocumento(
  documento: DocumentoDeMes,
): ComprobanteHistorico[] {
  if (documento.filas.length === 0) return []
  return documento.filas.split('\n').map((linea) => {
    const partes = linea.split('|')
    if (partes.length !== 12) {
      throw new Error('fila_historica_ilegible')
    }
    const [
      fecha,
      tipo,
      serie,
      numero,
      indiceCliente,
      estado,
      valorNacional,
      igvNacional,
      totalNacional,
      valorExtranjera,
      igvExtranjera,
      totalExtranjera,
    ] = partes
    const cliente = documento.clientes[Number(indiceCliente)]
    if (cliente === undefined || fecha === undefined || fecha.length !== 8) {
      throw new Error('fila_historica_ilegible')
    }
    return {
      fecha: `${fecha.slice(0, 4)}-${fecha.slice(4, 6)}-${fecha.slice(6, 8)}`,
      local: documento.local,
      tipo: tipo ?? '',
      serie: serie ?? '',
      numero: numero ?? '',
      cliente,
      estado: estado === '1' ? 'anulado' : 'emitido',
      montos: {
        nacional: {
          valor: Number(valorNacional),
          igv: Number(igvNacional),
          total: Number(totalNacional),
        },
        extranjera: {
          valor: Number(valorExtranjera),
          igv: Number(igvExtranjera),
          total: Number(totalExtranjera),
        },
      },
    }
  })
}
