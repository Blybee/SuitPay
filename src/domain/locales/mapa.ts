import { LOCALES_HISTORICOS } from '../ventas-historicas/tipos.ts'

/**
 * Los dos locales de la distribuidora. El mismo par que ya usa el
 * historial del sistema de escritorio (`LOCALES_HISTORICOS`): Lampa y
 * Paruro. No es un tercer catálogo.
 *
 * El local de un vendedor sale de las series de boleta y factura que
 * tiene asignadas y del establecimiento de esas series. Administrador
 * y jefe no emiten y no tienen serie: no se les inventa un local.
 */
export const LOCALES = LOCALES_HISTORICOS

export type Local = (typeof LOCALES)[number]

export const ETIQUETA_DE_LOCAL: Record<Local, string> = {
  lampa: 'Lampa',
  paruro: 'Paruro',
}

/**
 * Serie interna de la nota de venta. No va a SUNAT.
 * Coincide con el parser histórico (`NVL` / `NVP`).
 */
export const SERIE_NOTA_VENTA: Record<Local, string> = {
  lampa: 'NVL',
  paruro: 'NVP',
}

export type RolConLocal = 'vendedor' | 'administrador' | 'jefe' | string

export interface SerieAsignadaParaLocal {
  readonly tipoDocumento: string
  readonly establecimientoId: string | null
  readonly activa: boolean
  /** Local guardado al asignar la serie. Ausente en documentos viejos. */
  readonly local?: Local | null
}

export interface EstablecimientoConocido {
  readonly id: string
  readonly nombre: string
}

export type ResultadoDeLocal =
  | {
      readonly estado: 'local'
      readonly local: Local
      readonly establecimientoId: string
    }
  | { readonly estado: 'sin_emision' }
  | { readonly estado: 'sin_serie' }
  | {
      readonly estado: 'conflicto'
      readonly establecimientoIds: readonly string[]
    }
  | { readonly estado: 'desconocido'; readonly establecimientoId: string }

export function esLocal(valor: unknown): valor is Local {
  return valor === 'lampa' || valor === 'paruro'
}

export function idDeSerieNotaVenta(local: Local): string {
  return `${local}__nota_venta`
}

export function localDeSerieNotaVenta(serie: string): Local | null {
  const limpia = serie.trim().toUpperCase()
  if (limpia === SERIE_NOTA_VENTA.lampa) return 'lampa'
  if (limpia === SERIE_NOTA_VENTA.paruro) return 'paruro'
  return null
}

/** Serie de nota de venta: vacía (historial) o la de un local. Nunca B/F/T. */
export function serieNotaVentaEsValida(serie: string): boolean {
  return serie === '' || localDeSerieNotaVenta(serie) !== null
}

export function vistaPorDefecto(resultado: ResultadoDeLocal): Local | 'todas' {
  return resultado.estado === 'local' ? resultado.local : 'todas'
}

/**
 * Filtro de la lista. «Todas» incluye las que aún no tienen local.
 * Un local concreto no se las atribuye.
 */
export function filtrarPorLocal<T extends { readonly local?: Local | null }>(
  lista: readonly T[],
  filtro: Local | 'todas',
): readonly T[] {
  if (filtro === 'todas') return lista
  return lista.filter((cada) => cada.local === filtro)
}

/**
 * Campos que se escriben una sola vez al crear la cotización.
 * Conflicto, admin o serie desconocida no producen un local inventado.
 */
export function camposDeOrigen(
  resultado: ResultadoDeLocal,
): { readonly local: Local; readonly establecimientoId: string } | null {
  if (resultado.estado !== 'local') return null
  if (resultado.establecimientoId.trim() === '') return null
  return {
    local: resultado.local,
    establecimientoId: resultado.establecimientoId,
  }
}

export type MotivoDeBackfill =
  | 'ya_tiene_local'
  | 'no_pendiente'
  | 'sin_emision'
  | 'sin_serie'
  | 'conflicto'
  | 'desconocido'

export type DecisionDeBackfill =
  | { readonly accion: 'omitir'; readonly motivo: MotivoDeBackfill }
  | {
      readonly accion: 'escribir'
      readonly local: Local
      readonly establecimientoId: string
    }

/**
 * Backfill de cotizaciones pendientes. Idempotente: si ya tiene local,
 * no se reescribe aunque el creador haya cambiado de serie.
 */
export function decisionDeBackfill(entrada: {
  readonly estado: string
  readonly localActual: unknown
  readonly resultadoCreador: ResultadoDeLocal
}): DecisionDeBackfill {
  if (esLocal(entrada.localActual)) {
    return { accion: 'omitir', motivo: 'ya_tiene_local' }
  }
  if (entrada.estado !== 'pendiente') {
    return { accion: 'omitir', motivo: 'no_pendiente' }
  }
  const campos = camposDeOrigen(entrada.resultadoCreador)
  if (campos !== null) {
    return {
      accion: 'escribir',
      local: campos.local,
      establecimientoId: campos.establecimientoId,
    }
  }
  const estado = entrada.resultadoCreador.estado
  if (
    estado === 'sin_emision' ||
    estado === 'sin_serie' ||
    estado === 'conflicto' ||
    estado === 'desconocido'
  ) {
    return { accion: 'omitir', motivo: estado }
  }
  return { accion: 'omitir', motivo: 'desconocido' }
}

function normalizarNombre(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
}

/** El nombre del establecimiento nombra el local. «Lampazo» no es Lampa. */
export function localDesdeNombre(nombre: string): Local | null {
  const limpio = normalizarNombre(nombre)
  const lampa = /\blampa\b/.test(limpio)
  const paruro = /\bparuro\b/.test(limpio)
  if (lampa === paruro) return null
  return lampa ? 'lampa' : 'paruro'
}

function idLimpio(valor: string | null | undefined): string {
  return typeof valor === 'string' ? valor.trim() : ''
}

/**
 * Resuelve el local del vendedor.
 *
 * Boleta y factura en establecimientos distintos es un conflicto: no se
 * elige uno. Admin y jefe salen como `sin_emision` aunque alguien les
 * haya dejado una serie de prueba.
 */
export function resolverLocalDeVendedor(entrada: {
  readonly rol: RolConLocal
  readonly series: readonly SerieAsignadaParaLocal[]
  readonly establecimientos?: readonly EstablecimientoConocido[]
}): ResultadoDeLocal {
  if (entrada.rol !== 'vendedor') return { estado: 'sin_emision' }

  const activas = entrada.series.filter(
    (serie) =>
      serie.activa &&
      (serie.tipoDocumento === 'boleta' || serie.tipoDocumento === 'factura'),
  )
  if (activas.length === 0) return { estado: 'sin_serie' }

  const conEstablecimiento = activas.filter(
    (serie) => idLimpio(serie.establecimientoId) !== '',
  )
  if (conEstablecimiento.length === 0) return { estado: 'sin_serie' }

  const ids = [
    ...new Set(conEstablecimiento.map((serie) => idLimpio(serie.establecimientoId))),
  ]
  if (ids.length > 1) {
    return { estado: 'conflicto', establecimientoIds: ids }
  }

  const establecimientoId = ids[0] ?? ''
  const conocido = entrada.establecimientos?.find(
    (cada) => cada.id === establecimientoId,
  )
  const desdeNombre =
    conocido === undefined ? null : localDesdeNombre(conocido.nombre)
  const guardados = [
    ...new Set(conEstablecimiento.map((serie) => serie.local).filter(esLocal)),
  ]

  if (desdeNombre !== null) {
    if (guardados.some((local) => local !== desdeNombre)) {
      return { estado: 'conflicto', establecimientoIds: [establecimientoId] }
    }
    return { estado: 'local', local: desdeNombre, establecimientoId }
  }

  if (guardados.length === 1) {
    const local = guardados[0]
    if (local === undefined) return { estado: 'desconocido', establecimientoId }
    return { estado: 'local', local, establecimientoId }
  }
  if (guardados.length > 1) {
    return { estado: 'conflicto', establecimientoIds: [establecimientoId] }
  }
  return { estado: 'desconocido', establecimientoId }
}
