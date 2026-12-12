import { createFileRoute } from '@tanstack/react-router'
import { PanelSire } from '../../features/sire/panel.tsx'
import { GuardaSesion } from '../../features/sesion/GuardaSesion.tsx'

/**
 * SIRE: propuestas de SUNAT cruzadas con lo emitido en SuitPay.
 * Solo el administrador. El jefe no ve el enlace ni entra por la URL.
 */

export const Route = createFileRoute('/administracion/sire')({
  component: () => (
    <GuardaSesion roles={['administrador']}>
      <PanelSire />
    </GuardaSesion>
  ),
})
