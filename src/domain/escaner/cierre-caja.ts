import type { SucursalDeCaja } from './sucursal.ts'

export interface GastoDeCierre {
  readonly descripcion: string
  readonly monto: number
}

export interface PagoPendienteDeCierre {
  readonly cliente: string
  readonly deuda: number
}

export interface EntradaDeCierre {
  readonly ventas: number
  readonly caja: number
  readonly gastos: readonly GastoDeCierre[]
  readonly efectivoDia: number
  readonly pagosPendientes: readonly PagoPendienteDeCierre[]
}

export interface TotalesDeCierre {
  readonly gastosSum: number
  readonly pagosPendientesSum: number
  readonly total1: number
  readonly total2: number
  readonly total3: number
  readonly resultado: number
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/

/** Lunes de la semana (lunes–domingo) para un dateKey YYYY-MM-DD, en calendario civil. */
export function inicioDeSemanaDeCierre(dateKey: string): string {
  if (!FECHA.test(dateKey)) {
    throw new Error('Fecha de cierre inválida')
  }
  const year = Number(dateKey.slice(0, 4))
  const month = Number(dateKey.slice(5, 7))
  const day = Number(dateKey.slice(8, 10))
  const utc = Date.UTC(year, month - 1, day)
  const dia = new Date(utc).getUTCDay()
  const haciaLunes = dia === 0 ? 6 : dia - 1
  const lunes = new Date(utc - haciaLunes * 86_400_000)
  const y = lunes.getUTCFullYear()
  const m = String(lunes.getUTCMonth() + 1).padStart(2, '0')
  const d = String(lunes.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function idDeCierreSemanal(
  sucursal: SucursalDeCaja,
  weekStart: string,
): string {
  return `${sucursal}_${weekStart}`
}

export function sanitizarGastos(
  gastos: readonly GastoDeCierre[],
): GastoDeCierre[] {
  return gastos
    .map((g) => ({
      descripcion: g.descripcion.trim(),
      monto: Number(g.monto) || 0,
    }))
    .filter((g) => g.descripcion.length > 0 || g.monto !== 0)
}

export function sanitizarPagosPendientes(
  pagos: readonly PagoPendienteDeCierre[],
): PagoPendienteDeCierre[] {
  return pagos
    .map((p) => ({
      cliente: p.cliente.trim(),
      deuda: Number(p.deuda) || 0,
    }))
    .filter((p) => p.cliente.length > 0 && p.deuda > 0)
}

export function sanitizarEntradaDeCierre(
  entrada: Partial<EntradaDeCierre>,
): EntradaDeCierre {
  return {
    ventas: Number(entrada.ventas) || 0,
    caja: Number(entrada.caja) || 0,
    gastos: sanitizarGastos(entrada.gastos ?? []),
    efectivoDia: Number(entrada.efectivoDia) || 0,
    pagosPendientes: sanitizarPagosPendientes(entrada.pagosPendientes ?? []),
  }
}

/** Totales derivados. Las transferencias salen de los cobros vivos del día. */
export function totalesDeCierre(
  day: EntradaDeCierre,
  transferencias: number,
): TotalesDeCierre {
  const gastosSum = day.gastos.reduce(
    (sum, g) => sum + (Number(g.monto) || 0),
    0,
  )
  const pagosPendientesSum = day.pagosPendientes.reduce(
    (sum, p) => sum + (Number(p.deuda) || 0),
    0,
  )
  const total1 = (Number(day.ventas) || 0) + (Number(day.caja) || 0)
  const total2 = total1 - gastosSum
  const total3 =
    transferencias + (Number(day.efectivoDia) || 0) + pagosPendientesSum
  const resultado = total3 - total2
  return { gastosSum, pagosPendientesSum, total1, total2, total3, resultado }
}

export function presentacionDeCobro(
  source: string | undefined,
): 'verified' | 'percent' {
  return source === 'yape_notif' ? 'verified' : 'percent'
}

/** Texto del campo Ventas: dos decimales, también cuando el total es 0. */
export function textoDeVentas(valor: number): string {
  if (!Number.isFinite(valor)) return '0.00'
  return valor.toFixed(2)
}

/**
 * El error genérico de permiso no dice el siguiente paso. En el cierre sí.
 */
export function mensajeDeErrorDeCierre(mensaje: string): string {
  if (mensaje === 'Tu usuario no tiene permiso para esta operación.') {
    return `${mensaje} Pide el acceso al administrador.`
  }
  return mensaje
}

/**
 * Al abrir Cierre: si ese día ya tiene cierre guardado, se muestra lo guardado.
 * Si no, se usa el total de ventas del sistema.
 */
export function ventasAlAbrirCierre(entrada: {
  readonly guardado: number | null
  readonly sistema: number
}): number {
  return entrada.guardado === null ? entrada.sistema : entrada.guardado
}

/**
 * El dictado no pisa Ventas: ese valor sale de los comprobantes del día.
 * Caja, efectivo y gastos sí pueden venir del audio.
 */
export function aplicarDictadoDeCierre<T extends { readonly ventas: number }>(
  actual: T,
  dictado: {
    readonly ventas?: number
    readonly caja: number
    readonly efectivoDia: number
    readonly gastos: readonly {
      readonly descripcion: string
      readonly monto: number
    }[]
  },
): T & {
  readonly caja: number
  readonly efectivoDia: number
  readonly gastos: readonly {
    readonly descripcion: string
    readonly monto: number
  }[]
} {
  return {
    ...actual,
    ventas: actual.ventas,
    caja: dictado.caja,
    efectivoDia: dictado.efectivoDia,
    gastos: dictado.gastos,
  }
}

export function restanteYape(expiresAtMs: number, nowMs: number): string {
  const ms = Math.max(0, expiresAtMs - nowMs)
  const totalSec = Math.floor(ms / 1000)
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}
