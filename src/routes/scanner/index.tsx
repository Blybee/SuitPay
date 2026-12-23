import { createFileRoute } from '@tanstack/react-router'
import { GuardaSesion } from '../../features/sesion/GuardaSesion.tsx'
import { PantallaEscaner } from '../../features/escaner/pantalla.tsx'

export const Route = createFileRoute('/scanner/')({
  component: () => (
    <GuardaSesion roles={['cajero', 'administrador', 'jefe']}>
      <PantallaEscaner />
    </GuardaSesion>
  ),
})
