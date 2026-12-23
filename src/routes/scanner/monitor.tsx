import { createFileRoute } from '@tanstack/react-router'
import { GuardaSesion } from '../../features/sesion/GuardaSesion.tsx'
import { PantallaMonitorEscaner } from '../../features/escaner/monitor.tsx'

export const Route = createFileRoute('/scanner/monitor')({
  component: () => (
    <GuardaSesion roles={['cajero', 'administrador', 'jefe']}>
      <PantallaMonitorEscaner />
    </GuardaSesion>
  ),
})
