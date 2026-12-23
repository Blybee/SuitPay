import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TarjetaCobro } from '../../../src/features/escaner/tarjeta-cobro.tsx'
import type { CobroDelDia } from '../../../src/features/escaner/escuchar-cobros.ts'

function cobro(confidence: number): CobroDelDia {
  return {
    id: 'cobro-confianza',
    amount: 45,
    paymentMethod: 'plin',
    transactionCode: '55667788',
    paymentTime: '10:02',
    paymentDate: '2026-12-23',
    imageUrl: '',
    source: 'ocr',
    confidence,
  }
}

function pintar(confidence: number): void {
  render(
    <TarjetaCobro
      cobro={cobro(confidence)}
      puedeBorrar={false}
      puedeVerificar={false}
      duda={null}
      ahoraMs={0}
      onBorrar={() => undefined}
      onVerificar={() => undefined}
      onVerFoto={() => undefined}
      onResolverDuda={() => undefined}
    />,
  )
}

describe('confianza visible en la tarjeta de cobro', () => {
  it('una confianza 0.99 se muestra como 99% y no como 0.99%', () => {
    pintar(0.99)
    expect(screen.getByText('99%')).toBeTruthy()
    expect(screen.queryByText('0.99%')).toBeNull()
  })

  it('una confianza 91 se sigue mostrando como 91%', () => {
    pintar(91)
    expect(screen.getByText('91%')).toBeTruthy()
    expect(screen.queryByText('9100%')).toBeNull()
    expect(screen.queryByText('0.91%')).toBeNull()
  })
})
