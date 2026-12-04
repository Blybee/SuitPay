import type { Firestore } from 'firebase-admin/firestore'
import { idDeSerie } from '../../domain/documentos/tipos.ts'
import {
  esLocal,
  resolverLocalDeVendedor,
} from '../../domain/locales/mapa.ts'
import type {
  EstablecimientoConocido,
  ResultadoDeLocal,
  SerieAsignadaParaLocal,
} from '../../domain/locales/mapa.ts'
import { COLECCIONES, bd } from '../firebase/admin.ts'

/**
 * Una serie vieja puede no traer `activa`. Solo un apagado explícito la deja
 * fuera: el valor que no es el booleano apagado cuenta como vigente.
 */
function serieVigente(valor: unknown): boolean {
  return valor !== !1
}

function serieAsignada(
  datos: Record<string, unknown> | undefined,
): SerieAsignadaParaLocal | null {
  if (datos === undefined) return null
  const tipo = datos['tipoDocumento']
  if (tipo !== 'boleta' && tipo !== 'factura') return null
  return {
    tipoDocumento: tipo,
    establecimientoId:
      typeof datos['establecimientoId'] === 'string'
        ? datos['establecimientoId']
        : null,
    activa: serieVigente(datos['activa']),
    local: esLocal(datos['local']) ? datos['local'] : null,
  }
}

/**
 * Local del usuario a partir de sus series de boleta y factura.
 * No llama al proveedor: si el nombre del establecimiento hace falta,
 * el llamador lo pasa. Admin y jefe no leen series.
 */
export async function localDeVendedor(
  uid: string,
  rol: string,
  opciones: {
    readonly base?: Firestore
    readonly establecimientos?: readonly EstablecimientoConocido[]
  } = {},
): Promise<ResultadoDeLocal> {
  if (rol !== 'vendedor') {
    return resolverLocalDeVendedor({ rol, series: [] })
  }

  const base = opciones.base ?? bd()
  const coleccion = base.collection(COLECCIONES.series)
  const [boleta, factura] = await Promise.all([
    coleccion.doc(idDeSerie(uid, 'boleta')).get(),
    coleccion.doc(idDeSerie(uid, 'factura')).get(),
  ])
  const series = [boleta, factura].flatMap((documento) => {
    if (!documento.exists) return []
    const asignada = serieAsignada(documento.data())
    return asignada === null ? [] : [asignada]
  })

  return resolverLocalDeVendedor({
    rol,
    series,
    establecimientos: opciones.establecimientos,
  })
}
