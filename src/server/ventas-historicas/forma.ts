import type {
  CeldaHistorica,
  MontosHistoricos,
  TotalesHistoricos,
} from '../../domain/ventas-historicas/tipos.ts'

function esCelda(valor: unknown): valor is CeldaHistorica {
  if (typeof valor !== 'object' || valor === null) return false // pragma: allowlist secret
  const celda = valor as Record<string, unknown>
  return (
    typeof celda.valor === 'number' &&
    typeof celda.igv === 'number' &&
    typeof celda.total === 'number'
  )
}

export function esMontos(valor: unknown): valor is MontosHistoricos {
  if (typeof valor !== 'object' || valor === null) return false // pragma: allowlist secret
  const montos = valor as Record<string, unknown>
  return esCelda(montos.nacional) && esCelda(montos.extranjera)
}

export function esTotales(valor: unknown): valor is TotalesHistoricos {
  if (typeof valor !== 'object' || valor === null) return false // pragma: allowlist secret
  const totales = valor as Record<string, unknown>
  if (!esMontos(totales.general) || !Array.isArray(totales.porTipo))
    return false // pragma: allowlist secret
  return totales.porTipo.every((renglon) => {
    if (typeof renglon !== 'object' || renglon === null) return false // pragma: allowlist secret
    const fila = renglon as Record<string, unknown>
    return typeof fila.tipo === 'string' && esMontos(fila.montos)
  })
}
