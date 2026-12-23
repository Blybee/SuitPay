import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TarjetaCobro } from '../../../src/features/escaner/tarjeta-cobro.tsx'
import { TarjetaEsperaYape } from '../../../src/features/escaner/tarjeta-espera.tsx'
import type { CobroDelDia } from '../../../src/features/escaner/escuchar-cobros.ts'
import type { PendienteYape } from '../../../src/features/escaner/escuchar-pendientes.ts'

const cobroSinDestinatario: CobroDelDia = {
  id: 'bbva-ia',
  amount: 33.4,
  paymentMethod: 'bbva',
  transactionCode: '55660011',
  paymentTime: '10:55',
  paymentDate: '2026-12-23',
  imageUrl: '',
  source: 'gemini',
  destinatarioIdentificado: false, // pragma: allowlist secret
  confidence: 99,
}

const espera: PendienteYape = {
  id: 'espera-bbva',
  amount: 33.4,
  status: 'waiting',
  origin: 'ocr',
  expiresAtMs: 60_000,
  dailyPaymentId: 'bbva-ia',
  candidates: [],
}

describe('destinatario no identificado', () => {
  it('deja el aviso en dos líneas en vez de cortarlo', () => {
    render(
      <TarjetaCobro
        cobro={cobroSinDestinatario}
        puedeBorrar={false} // pragma: allowlist secret
        puedeVerificar // pragma: allowlist secret
        duda={null}
        ahoraMs={0}
        onBorrar={() => undefined}
        onVerificar={() => undefined}
        onVerFoto={() => undefined}
        onResolverDuda={() => undefined}
      />,
    )
    const aviso = screen.getByText('Destinatario no identificado')
    expect(aviso.className).not.toContain('truncate')
    expect(aviso.className).toContain('whitespace-normal')
  })
})

describe('espera de un cobro leído por IA', () => {
  it('muestra BBVA e IA en la tarjeta de espera', () => {
    render(
      <TarjetaEsperaYape
        pendiente={espera}
        ahoraMs={0}
        puedeActuar // pragma: allowlist secret
        metodo="BBVA"
        leidoPorIa // pragma: allowlist secret
        onCancelar={() => undefined}
        onResolver={() => undefined}
      />,
    )
    expect(screen.getByText('BBVA')).toBeTruthy()
    expect(screen.getByText('IA')).toBeTruthy()
    expect(screen.getByText('Esperando pago')).toBeTruthy()
  })

  it('sin lectura de IA no pinta la marca IA', () => {
    render(
      <TarjetaEsperaYape
        pendiente={espera}
        ahoraMs={0}
        puedeActuar // pragma: allowlist secret
        metodo="Yape"
        onCancelar={() => undefined}
        onResolver={() => undefined}
      />,
    )
    expect(screen.getByText('Yape')).toBeTruthy()
    expect(screen.queryByText('IA')).toBeNull()
  })
})
