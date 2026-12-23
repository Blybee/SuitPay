import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ListaPagosRecibidos } from '../../../src/features/conciliacion/lista-pagos-recibidos.tsx'
import type { FilaDePagoRecibido } from '../../../src/domain/conciliacion/listado.ts'

const pagoLampa: FilaDePagoRecibido = {
  id: 'pago-1',
  hora: '10:02',
  fecha: '2026-12-23',
  medio: 'yape',
  montoSoles: 25,
  codigo: 'YAPE25',
  origen: 'yape_notif',
  pagador: 'Ana Demo',
  sucursal: 'lampa',
  estadoVerificacion: 'confirmada',
  vinculo: {
    estado: 'propuesto',
    certeza: 'alta',
    ambiguo: false, // pragma: allowlist secret
    ventaPropuestaId: 'venta-1',
    ventaVinculadaId: null,
    ventaEtiqueta: 'NVL-21',
  },
}

const acciones = {
  onConfirmar: vi.fn(async () => undefined),
  onRechazar: vi.fn(async () => undefined),
  onVincular: vi.fn(async () => undefined),
}

describe('ListaPagosRecibidos', () => {
  it('muestra la fecha en dd/mm/aaaa y el origen legible', () => {
    render(
      <ListaPagosRecibidos
        pagos={[pagoLampa]}
        ventas={[]}
        fecha="2026-12-23"
        onCambiarFecha={() => undefined}
        busqueda=""
        onCambiarBusqueda={() => undefined}
        {...acciones}
      />,
    )

    expect(screen.getByLabelText('Fecha')).toHaveValue('23/12/2026')
    expect(screen.getByLabelText('Fecha')).not.toHaveValue('12/23/2026')
    expect(screen.getAllByText('Aviso Yape').length).toBeGreaterThan(0)
    expect(screen.queryByText('yape_notif')).toBeNull()
  })

  it('el vacío del día no usa el mismo texto que una búsqueda sin resultados', async () => {
    const usuario = userEvent.setup()
    const onCambiarBusqueda = vi.fn()
    const { rerender } = render(
      <ListaPagosRecibidos
        pagos={[]}
        ventas={[]}
        fecha="2026-12-23"
        onCambiarFecha={() => undefined}
        busqueda=""
        onCambiarBusqueda={onCambiarBusqueda}
        {...acciones}
      />,
    )

    expect(
      screen.getByText('No hay pagos recibidos el 23/12/2026'),
    ).toBeVisible()
    expect(screen.getByText('Cambia la fecha para ver otro día.')).toBeVisible()
    expect(screen.queryByText('0')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Limpiar búsqueda' })).toBeNull()

    rerender(
      <ListaPagosRecibidos
        pagos={[pagoLampa]}
        ventas={[]}
        fecha="2026-12-23"
        onCambiarFecha={() => undefined}
        busqueda="no-existe"
        onCambiarBusqueda={onCambiarBusqueda}
        {...acciones}
      />,
    )

    expect(
      screen.getByText('Ningún pago coincide con la búsqueda'),
    ).toBeVisible()
    expect(
      screen.queryByText('No hay pagos recibidos el 23/12/2026'),
    ).toBeNull()
    await usuario.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }))
    expect(onCambiarBusqueda).toHaveBeenCalledWith('')
  })

  it('en carga no deja el contador 0 ni datos de la lista', () => {
    render(
      <ListaPagosRecibidos
        pagos={[pagoLampa]}
        ventas={[]}
        fecha="2026-12-23"
        onCambiarFecha={() => undefined}
        busqueda=""
        onCambiarBusqueda={() => undefined}
        cargando
        {...acciones}
      />,
    )

    expect(screen.queryByText('YAPE25')).toBeNull()
    expect(screen.queryByText('0')).toBeNull()
    expect(screen.queryByText('1 pago')).toBeNull()
  })

  it('el cajero no ve la columna Sucursal; el jefe ve Lampa', () => {
    const { rerender } = render(
      <ListaPagosRecibidos
        pagos={[pagoLampa]}
        ventas={[]}
        fecha="2026-12-23"
        onCambiarFecha={() => undefined}
        busqueda=""
        onCambiarBusqueda={() => undefined}
        mostrarSucursal={false} // pragma: allowlist secret
        {...acciones}
      />,
    )

    const tablaCajero = screen.getByRole('table')
    expect(within(tablaCajero).queryByText('Sucursal')).toBeNull()
    expect(within(tablaCajero).queryByText('Lampa')).toBeNull()
    expect(screen.queryByLabelText('Tienda')).toBeNull()

    rerender(
      <ListaPagosRecibidos
        pagos={[pagoLampa]}
        ventas={[]}
        fecha="2026-12-23"
        onCambiarFecha={() => undefined}
        busqueda=""
        onCambiarBusqueda={() => undefined}
        mostrarSucursal
        filtroTienda="todas"
        onCambiarFiltroTienda={() => undefined}
        {...acciones}
      />,
    )

    const tablaJefe = screen.getByRole('table')
    expect(within(tablaJefe).getByText('Sucursal')).toBeVisible()
    expect(within(tablaJefe).getByText('Lampa')).toBeVisible()
    expect(screen.getByLabelText('Tienda')).toBeVisible()
  })

  it('al vincular, la venta se elige en la fila con S/ y sin tapar el cobro', async () => {
    const usuario = userEvent.setup()
    render(
      <ListaPagosRecibidos
        pagos={[pagoLampa]}
        ventas={[
          {
            id: 'venta-1',
            etiqueta: 'NVL-21',
            totalCentimos: 2500,
            medio: 'yape',
            hora: '10:02',
            sucursal: 'lampa',
          },
          {
            id: 'venta-efectivo',
            etiqueta: 'NVL-99',
            totalCentimos: 1800,
            medio: 'efectivo',
            hora: '10:10',
            sucursal: 'lampa',
          },
          {
            id: 'venta-paruro',
            etiqueta: 'NVL-77',
            totalCentimos: 2500,
            medio: 'yape',
            hora: '10:05',
            sucursal: 'paruro',
          },
        ]}
        fecha="2026-12-23"
        onCambiarFecha={() => undefined}
        busqueda=""
        onCambiarBusqueda={() => undefined}
        {...acciones}
      />,
    )

    const tabla = screen.getByRole('table')
    expect(within(tabla).queryByRole('option', { name: /NVL-21/ })).toBeNull()
    await usuario.click(within(tabla).getByRole('button', { name: 'Vincular' }))
    const lista = within(tabla).getByRole('listbox', { name: 'Venta' })
    expect(within(lista).getByRole('option', { name: 'NVL-21 · yape · S/ 25.00' })).toBeVisible()
    expect(within(lista).queryByRole('option', { name: /NVL-99/ })).toBeNull()
    expect(within(lista).queryByRole('option', { name: /NVL-77/ })).toBeNull()
    expect(within(tabla).getByText('YAPE25')).toBeVisible()
    expect(within(tabla).getByText('Elegir venta')).toBeVisible()
  })

  it('con filas muestra el contador con unidad', () => {
    render(
      <ListaPagosRecibidos
        pagos={[pagoLampa]}
        ventas={[]}
        fecha="2026-12-23"
        onCambiarFecha={() => undefined}
        busqueda=""
        onCambiarBusqueda={() => undefined}
        {...acciones}
      />,
    )

    expect(screen.getByText('1 pago')).toBeInTheDocument()
  })
})
