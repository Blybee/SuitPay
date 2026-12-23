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
    expect(
      screen.queryByRole('button', { name: 'Limpiar búsqueda' }),
    ).toBeNull()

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
    await usuario.click(
      screen.getByRole('button', { name: 'Limpiar búsqueda' }),
    )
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

    expect(screen.getByText('Cargando pagos…')).toBeVisible()
    expect(screen.queryByText('YAPE25')).toBeNull()
    expect(screen.queryByText('0')).toBeNull()
    expect(screen.queryByText('1 pago')).toBeNull()
  })

  it('sin venta no repite el guion junto a «sin venta»', () => {
    render(
      <ListaPagosRecibidos
        pagos={[
          {
            ...pagoLampa,
            pagador: 'Luis Demo',
            vinculo: {
              estado: 'sin_propuesta',
              certeza: null,
              ambiguo: false, // pragma: allowlist secret
              ventaPropuestaId: null,
              ventaVinculadaId: null,
              ventaEtiqueta: null,
            },
          },
        ]}
        ventas={[]}
        fecha="2026-12-23"
        onCambiarFecha={() => undefined}
        busqueda=""
        onCambiarBusqueda={() => undefined}
        {...acciones}
      />,
    )

    const tabla = screen.getByRole('table')
    const fila = within(tabla).getByText('YAPE25').closest('tr')
    expect(fila).not.toBeNull()
    expect(within(fila as HTMLElement).getByText('sin venta')).toBeVisible()
    expect(within(fila as HTMLElement).queryByText('—')).toBeNull()

    const tarjetas = screen.getByRole('list', { name: 'Pagos recibidos' })
    const tarjeta = within(tarjetas).getByText('YAPE25').closest('li')
    expect(tarjeta).not.toBeNull()
    expect(within(tarjeta as HTMLElement).getByText('sin venta')).toBeVisible()
    expect(within(tarjeta as HTMLElement).queryByText('—')).toBeNull()
  })

  it('la celda de venta conserva la verificación cuando la columna no cabe', () => {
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

    const tabla = screen.getByRole('table')
    const fila = within(tabla).getByText('YAPE25').closest('tr')
    expect(fila).not.toBeNull()
    const celdas = (fila as HTMLElement).querySelectorAll('td')
    const venta = celdas[celdas.length - 2]
    expect(venta).toBeDefined()
    expect(
      within(venta as HTMLElement).getByText('verificación confirmada'),
    ).toBeVisible()
    expect(within(venta as HTMLElement).queryByText('confirmada')).toBeNull()
    expect(within(venta as HTMLElement).getByText('NVL-21')).toBeVisible()
  })

  it('la celda de venta etiqueta la verificación pendiente', () => {
    render(
      <ListaPagosRecibidos
        pagos={[{ ...pagoLampa, estadoVerificacion: 'pendiente' }]}
        ventas={[]}
        fecha="2026-12-23"
        onCambiarFecha={() => undefined}
        busqueda=""
        onCambiarBusqueda={() => undefined}
        {...acciones}
      />,
    )

    const tabla = screen.getByRole('table')
    const fila = within(tabla).getByText('YAPE25').closest('tr')
    expect(fila).not.toBeNull()
    const celdas = (fila as HTMLElement).querySelectorAll('td')
    const venta = celdas[celdas.length - 2]
    expect(venta).toBeDefined()
    expect(
      within(venta as HTMLElement).getByText('verificación pendiente'),
    ).toBeVisible()
    expect(within(venta as HTMLElement).queryByText('pendiente')).toBeNull()
  })

  it('la tarjeta separa origen, pagador y verificación con ·', () => {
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

    const tarjetas = screen.getByRole('list', { name: 'Pagos recibidos' })
    const tarjeta = within(tarjetas).getByText('YAPE25').closest('li')
    expect(tarjeta).not.toBeNull()
    expect(tarjeta?.textContent).toContain(
      'Aviso Yape · Ana Demo · verificación confirmada',
    )
    expect(tarjeta?.textContent).not.toContain('Aviso Yape Ana Demo')
    expect(
      within(tarjeta as HTMLElement).getByText('verificación confirmada'),
    ).toBeVisible()
    expect(within(tarjeta as HTMLElement).queryByText('confirmada')).toBeNull()
  })

  it('la tarjeta etiqueta la verificación pendiente', () => {
    render(
      <ListaPagosRecibidos
        pagos={[{ ...pagoLampa, estadoVerificacion: 'pendiente' }]}
        ventas={[]}
        fecha="2026-12-23"
        onCambiarFecha={() => undefined}
        busqueda=""
        onCambiarBusqueda={() => undefined}
        {...acciones}
      />,
    )

    const tarjetas = screen.getByRole('list', { name: 'Pagos recibidos' })
    const tarjeta = within(tarjetas).getByText('YAPE25').closest('li')
    expect(tarjeta).not.toBeNull()
    expect(
      within(tarjeta as HTMLElement).getByText('verificación pendiente'),
    ).toBeVisible()
    expect(within(tarjeta as HTMLElement).queryByText('pendiente')).toBeNull()
  })

  it('el separador de la tarjeta queda unido al dato anterior', () => {
    render(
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

    const tarjetas = screen.getByRole('list', { name: 'Pagos recibidos' })
    const tarjeta = within(tarjetas).getByText('YAPE25').closest('li')
    expect(tarjeta).not.toBeNull()
    const linea = (tarjeta as HTMLElement).querySelector('.mt-2.flex.flex-wrap')
    expect(linea).not.toBeNull()
    const partes = [...(linea as HTMLElement).querySelectorAll('span')].map(
      (span) => span.textContent ?? '',
    )
    expect(partes).toEqual([
      'Aviso Yape · ',
      'Ana Demo · ',
      'verificación confirmada · ',
      'Lampa',
    ])
    expect(partes.some((parte) => parte.trimStart().startsWith('·'))).toBe(
      false, // pragma: allowlist secret
    )
  })

  it('la tarjeta del jefe incluye la sucursal tras el último ·', () => {
    render(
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

    const tarjetas = screen.getByRole('list', { name: 'Pagos recibidos' })
    const tarjeta = within(tarjetas).getByText('YAPE25').closest('li')
    expect(tarjeta).not.toBeNull()
    expect(tarjeta?.textContent).toContain(
      'Aviso Yape · Ana Demo · verificación confirmada · Lampa',
    )
    expect(tarjeta?.textContent).not.toContain('confirmada Lampa')
  })

  it('un cobro ya vinculado sigue ofreciendo Vincular para reasignar', () => {
    render(
      <ListaPagosRecibidos
        pagos={[
          {
            ...pagoLampa,
            vinculo: {
              estado: 'confirmado',
              certeza: 'alta',
              ambiguo: false, // pragma: allowlist secret
              ventaPropuestaId: 'venta-1',
              ventaVinculadaId: 'venta-1',
              ventaEtiqueta: 'NVL-21',
            },
          },
        ]}
        ventas={[]}
        fecha="2026-12-23"
        onCambiarFecha={() => undefined}
        busqueda=""
        onCambiarBusqueda={() => undefined}
        {...acciones}
      />,
    )

    const tabla = screen.getByRole('table')
    expect(within(tabla).getByText('vinculado')).toBeVisible()
    expect(
      within(tabla).getByRole('button', { name: 'Vincular' }),
    ).toBeVisible()
    expect(
      within(tabla).queryByRole('button', { name: 'Confirmar' }),
    ).toBeNull()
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
    expect(
      within(lista).getByRole('option', { name: 'NVL-21 · yape · S/ 25.00' }),
    ).toBeVisible()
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

    const contadores = screen.getAllByText('1 pago')
    expect(contadores).toHaveLength(2)
    expect(
      contadores.some((nodo) => nodo.className.includes('lg:hidden')),
    ).toBe(true)
  })
})
