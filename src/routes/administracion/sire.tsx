import { createFileRoute } from '@tanstack/react-router'
import { demoDeBusqueda } from '../../features/sire/sireDemo.ts'
import { PanelSire } from '../../features/sire/panel.tsx'
import { GuardaSesion } from '../../features/sesion/GuardaSesion.tsx'

/**
 * SIRE: propuestas de SUNAT cruzadas con lo emitido en SuitPay.
 * Solo el administrador. El jefe no ve el enlace ni entra por la URL.
 *
 * `?demo=1` muestra el periodo de noviembre 2026 desde el fixture en memoria.
 * `?demo=0` vuelve al flujo real. El panel persiste el flag en sessionStorage.
 */

export const Route = createFileRoute('/administracion/sire')({
  validateSearch: (search: Record<string, unknown>): { demo?: '1' | '0' } => {
    const demo = demoDeBusqueda(search)
    return demo === null ? {} : { demo }
  },
  component: PaginaSire,
})

function PaginaSire() {
  const { demo } = Route.useSearch()
  return (
    <GuardaSesion roles={['administrador']}>
      <PanelSire demo={demo} />
    </GuardaSesion>
  )
}
