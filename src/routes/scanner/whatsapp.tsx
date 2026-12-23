import { createFileRoute } from '@tanstack/react-router'
import { GuardaSesion } from '../../features/sesion/GuardaSesion.tsx'
import { TableroWhatsApp } from '../../features/whatsapp/tablero.tsx'

export const Route = createFileRoute('/scanner/whatsapp')({
  component: () => (
    <GuardaSesion roles={['cajero', 'administrador', 'jefe']}>
      <TableroWhatsApp />
    </GuardaSesion>
  ),
})
