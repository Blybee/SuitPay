import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FilaDePagoRecibido } from '../../../src/domain/conciliacion/listado.ts'

const listarPagosRecibidosFn = vi.fn()

vi.mock('../../../src/features/conciliacion/conciliacion.funciones.ts', () => ({
  listarPagosRecibidosFn: (...args: unknown[]) => listarPagosRecibidosFn(...args),
  confirmarVinculoFn: vi.fn(),
  rechazarVinculoFn: vi.fn(),
  vincularCobroAManoFn: vi.fn(),
}))

vi.mock('../../../src/features/sesion/almacen.ts', () => ({
  usarSesion: (selector: (estado: { rol: string }) => unknown) =>
    selector({ rol: 'cajero' }),
}))

vi.mock('../../../src/features/notificaciones/almacen.ts', () => ({
  usarNotificaciones: (selector: (estado: { mostrar: () => void }) => unknown) =>
    selector({ mostrar: () => undefined }),
}))

const { PantallaPagosRecibidos } = await import(
  '../../../src/features/conciliacion/pantalla-pagos.tsx'
)

const pagoHoy: FilaDePagoRecibido = {
  id: 'pago-hoy',
  hora: '10:02',
  fecha: '2026-12-23',
  medio: 'yape',
  montoSoles: 25,
  codigo: 'HOY25',
  origen: 'ocr',
  pagador: null,
  sucursal: 'lampa',
  estadoVerificacion: 'confirmada',
  vinculo: {
    estado: 'sin_propuesta',
    certeza: null,
    ambiguo: false, // pragma: allowlist secret
    ventaPropuestaId: null,
    ventaVinculadaId: null,
    ventaEtiqueta: null,
  },
}

describe('PantallaPagosRecibidos sin red', () => {
  beforeEach(() => {
    listarPagosRecibidosFn.mockReset()
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    })
  })

  it('al fallar el cambio de fecha no deja en pantalla los cobros del día anterior', async () => {
    const usuario = userEvent.setup()
    listarPagosRecibidosFn.mockResolvedValueOnce({
      ok: true,
      resultado: { pagos: [pagoHoy], ventas: [] },
    })
    render(<PantallaPagosRecibidos />)
    expect((await screen.findAllByText('HOY25')).length).toBeGreaterThan(0)

    listarPagosRecibidosFn.mockRejectedValueOnce(new Error('sin red'))
    const fecha = screen.getByLabelText('Fecha')
    await usuario.clear(fecha)
    await usuario.type(fecha, '22/12/2026')

    expect(
      await screen.findByText('No se pudieron leer los pagos recibidos.'),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeVisible()
    expect(screen.queryByText('HOY25')).toBeNull()
    expect(screen.queryByText('Cargando pagos')).toBeNull()
  })

  it('Reintentar vuelve a pedir la fecha nueva', async () => {
    const usuario = userEvent.setup()
    listarPagosRecibidosFn.mockResolvedValueOnce({
      ok: true,
      resultado: { pagos: [pagoHoy], ventas: [] },
    })
    render(<PantallaPagosRecibidos />)
    expect((await screen.findAllByText('HOY25')).length).toBeGreaterThan(0)

    listarPagosRecibidosFn.mockRejectedValueOnce(new Error('sin red'))
    const fecha = screen.getByLabelText('Fecha')
    await usuario.clear(fecha)
    await usuario.type(fecha, '22/12/2026')
    await screen.findByRole('button', { name: 'Reintentar' })

    listarPagosRecibidosFn.mockResolvedValueOnce({
      ok: true,
      resultado: { pagos: [], ventas: [] },
    })
    await usuario.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => {
      expect(
        screen.getByText('No hay pagos recibidos el 22/12/2026'),
      ).toBeVisible()
    })
    expect(listarPagosRecibidosFn).toHaveBeenLastCalledWith({
      data: { fecha: '2026-12-22', sucursal: undefined },
    })
  })
})
