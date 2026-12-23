import { createFileRoute } from '@tanstack/react-router'
import { GuardaSesion } from '../../features/sesion/GuardaSesion.tsx'
import { PantallaPagosRecibidos } from '../../features/conciliacion/pantalla-pagos.tsx'

export const Route = createFileRoute('/scanner/pagos')({
  component: () => (
    <GuardaSesion roles={['cajero', 'administrador', 'jefe']}>
      <PantallaPagosRecibidos />
    </GuardaSesion>
  ),
})
