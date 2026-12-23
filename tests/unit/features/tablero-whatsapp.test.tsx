import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { TableroWhatsApp } from '../../../src/features/whatsapp/tablero.tsx'
import {
  cargadorWhatsAppDisponibleFn,
  leerImagenFotoWhatsAppFn,
  listarFotosWhatsAppFn,
  marcarFotoWhatsAppFn,
  procesarLoteWhatsAppFn,
  quitarFotoWhatsAppFn,
} from '../../../src/features/whatsapp/whatsapp.funciones.ts'
import { leerSucursalDeCajaFn } from '../../../src/features/escaner/escaner.funciones.ts'

let rolActual: 'cajero' | 'jefe' = 'cajero'

vi.mock('../../../src/features/sesion/almacen.ts', () => ({
  usarSesion: (selector: (estado: { rol: string }) => unknown) =>
    selector({ rol: rolActual }),
}))

vi.mock('../../../src/features/notificaciones/almacen.ts', () => ({
  usarNotificaciones: (
    selector: (estado: { mostrar: () => void }) => unknown,
  ) => selector({ mostrar: () => undefined }),
}))

vi.mock('../../../src/features/whatsapp/whatsapp.funciones.ts', () => ({
  listarFotosWhatsAppFn: vi.fn(),
  marcarFotoWhatsAppFn: vi.fn(),
  procesarLoteWhatsAppFn: vi.fn(),
  quitarFotoWhatsAppFn: vi.fn(),
  leerImagenFotoWhatsAppFn: vi.fn(),
  cargadorWhatsAppDisponibleFn: vi.fn(),
  cargarFotoInternaWhatsAppFn: vi.fn(),
}))

vi.mock('../../../src/features/escaner/escaner.funciones.ts', () => ({
  leerSucursalDeCajaFn: vi.fn(),
}))

vi.mock('../../../src/features/escaner/visor-comprobante.tsx', () => ({
  VisorDeComprobante: () => null,
}))

const listar = vi.mocked(listarFotosWhatsAppFn)
const marcar = vi.mocked(marcarFotoWhatsAppFn)
const procesar = vi.mocked(procesarLoteWhatsAppFn)
const quitar = vi.mocked(quitarFotoWhatsAppFn)
const leerImagen = vi.mocked(leerImagenFotoWhatsAppFn)
const cargador = vi.mocked(cargadorWhatsAppDisponibleFn)
const sucursal = vi.mocked(leerSucursalDeCajaFn)

const fotoPago = {
  id: 'wamid.demo-lampa-1',
  nombrePerfil: 'Cliente Lampa',
  telefono: '51900000001',
  timestampUnix: 1_700_000_000,
  sucursal: 'lampa',
  estado: 'es_pago',
  procesada: false, // pragma: allowlist secret
  mimeType: 'image/jpeg',
}

function botonProcesar(): HTMLElement {
  const botones = screen.getAllByRole('button', {
    name: /Procesar( \d+ pagos?)?/,
  })
  const activo = botones.find((boton) => !(boton as HTMLButtonElement).disabled)
  return activo ?? botones[0]!
}

describe('TableroWhatsApp', () => {
  beforeAll(() => {
    if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
      HTMLDialogElement.prototype.showModal = function (
        this: HTMLDialogElement,
      ) {
        this.setAttribute('open', '')
      }
      HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
        this.removeAttribute('open')
        this.dispatchEvent(new Event('close'))
      }
    }
  })

  beforeEach(() => {
    rolActual = 'cajero'
    listar.mockReset()
    marcar.mockReset()
    procesar.mockReset()
    quitar.mockReset()
    leerImagen.mockReset()
    cargador.mockReset()
    sucursal.mockReset()
    sucursal.mockResolvedValue({ ok: true, resultado: { sucursal: 'lampa' } })
    cargador.mockResolvedValue({ ok: true, resultado: { disponible: false } }) // pragma: allowlist secret
    leerImagen.mockResolvedValue({
      ok: true,
      resultado: { mimeType: 'image/jpeg', base64: 'aaaa' },
    })
    marcar.mockResolvedValue({ ok: true, resultado: { status: 'ok' } })
    quitar.mockResolvedValue({ ok: true, resultado: { status: 'ok' } })
  })

  it('mientras carga no muestra el vacío', async () => {
    let resolver: (valor: { ok: true; resultado: never[] }) => void = () =>
      undefined
    listar.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolver = resolve
        }),
    )
    render(<TableroWhatsApp />)
    expect(await screen.findByText('Cargando fotos…')).toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: 'Procesar pagos' })[0],
    ).toBeDisabled()
    expect(
      screen.queryByRole('button', { name: 'Procesar 0 pagos' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('Todavía no llegaron fotos de WhatsApp'),
    ).not.toBeInTheDocument()
    resolver({ ok: true, resultado: [] })
    expect(
      await screen.findByText('Todavía no llegaron fotos de WhatsApp'),
    ).toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: 'Procesar pagos' })[0],
    ).toBeDisabled()
    expect(
      screen.queryByRole('button', { name: 'Procesar 0 pagos' }),
    ).not.toBeInTheDocument()
  })

  it('si la lectura falla muestra Reintentar y no el vacío', async () => {
    listar.mockResolvedValue({ ok: false }) // pragma: allowlist secret
    render(<TableroWhatsApp />)
    expect(
      await screen.findByText('No se pudieron leer las fotos.'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Reintentar' }),
    ).toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: 'Procesar pagos' })[0],
    ).toBeDisabled()
    expect(
      screen.queryByRole('button', { name: 'Procesar 0 pagos' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('Todavía no llegaron fotos de WhatsApp'),
    ).not.toBeInTheDocument()
  })

  it('Procesar dice cuántas hay y queda apagado sin selección', async () => {
    const usuario = userEvent.setup()
    listar.mockResolvedValue({ ok: true, resultado: [fotoPago] })
    render(<TableroWhatsApp />)
    expect(await screen.findByText('Cliente Lampa')).toBeInTheDocument()
    const apagado = screen.getAllByRole('button', { name: 'Procesar pagos' })
    expect(apagado[0]).toBeDisabled()
    expect(
      screen.queryByRole('button', { name: 'Procesar 0 pagos' }),
    ).not.toBeInTheDocument()
    await usuario.click(screen.getByLabelText('Incluir'))
    expect(botonProcesar()).toHaveTextContent('Procesar 1 pago')
    expect(botonProcesar()).not.toHaveTextContent('Procesar 1 pagos')
    expect(botonProcesar()).not.toBeDisabled()
  })

  it('una foto procesada no muestra Es pago ni Incluir', async () => {
    listar.mockResolvedValue({
      ok: true,
      resultado: [{ ...fotoPago, procesada: true }],
    })
    render(<TableroWhatsApp />)
    expect(await screen.findByText(/procesada/)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Es pago' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Incluir')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Quitar foto' }),
    ).not.toBeInTheDocument()
  })

  it('el resultado del lote no muestra el id ni el motivo crudo', async () => {
    const usuario = userEvent.setup()
    listar.mockResolvedValue({ ok: true, resultado: [fotoPago] })
    procesar.mockResolvedValue({
      ok: true,
      resultado: [
        {
          fotoId: 'wamid.demo-lampa-1',
          resultado: 'omitida',
          motivo: 'no_marcada_pago',
        },
      ],
    })
    render(<TableroWhatsApp />)
    await screen.findByText('Cliente Lampa')
    await usuario.click(screen.getByLabelText('Incluir'))
    await usuario.click(botonProcesar())
    await waitFor(() => {
      expect(screen.getByTestId('resultado-lote')).toHaveTextContent(
        'Cliente Lampa',
      )
    })
    const texto = screen.getByTestId('resultado-lote').textContent ?? ''
    expect(texto).toContain('omitida: no marcada como pago')
    expect(texto).not.toContain('wamid.demo-lampa-1')
    expect(texto).not.toContain('no_marcada_pago')
  })

  it('a ancho de tableta el cajero no parte las tarjetas en dos columnas', async () => {
    listar.mockResolvedValue({ ok: true, resultado: [fotoPago] })
    const { container } = render(<TableroWhatsApp />)
    await screen.findByText('Cliente Lampa')
    const rejilla = container.querySelector('[data-rejilla-fotos]')
    expect(rejilla).not.toBeNull()
    expect(rejilla?.className).not.toMatch(/(?:^|\s)md:grid-cols-2(?:\s|$)/)
    expect(rejilla?.className).toMatch(/(?:^|\s)lg:grid-cols-2(?:\s|$)/)
    expect(rejilla?.className).toMatch(/(?:^|\s)xl:grid-cols-3(?:\s|$)/)
  })

  it('con dos fotos el botón vuelve al plural', async () => {
    const usuario = userEvent.setup()
    listar.mockResolvedValue({
      ok: true,
      resultado: [
        fotoPago,
        {
          ...fotoPago,
          id: 'wamid.demo-lampa-2',
          nombrePerfil: 'Cliente Lampa 2',
          telefono: '51900000004',
        },
      ],
    })
    render(<TableroWhatsApp />)
    await screen.findByText('Cliente Lampa 2')
    const casillas = screen.getAllByLabelText('Incluir')
    await usuario.click(casillas[0]!)
    await usuario.click(casillas[1]!)
    expect(botonProcesar()).toHaveTextContent('Procesar 2 pagos')
  })

  it('el jefe sin fotos de un filtro no ve el texto del cajero', async () => {
    const usuario = userEvent.setup()
    rolActual = 'jefe'
    listar.mockResolvedValue({ ok: true, resultado: [] })
    cargador.mockResolvedValue({ ok: true, resultado: { disponible: true } })
    render(<TableroWhatsApp />)
    expect(
      await screen.findByText('Todavía no llegaron fotos de WhatsApp'),
    ).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Lampa' }))
    expect(
      await screen.findByText('No hay fotos para este filtro.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/Herramienta de prueba/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Cargar fotos de prueba' }),
    ).toBeInTheDocument()
  })

  it('con una sola foto la X de la tarjeta pide confirmación y Cancelar no quita', async () => {
    const usuario = userEvent.setup()
    listar.mockResolvedValue({ ok: true, resultado: [fotoPago] })
    render(<TableroWhatsApp />)
    await screen.findByText('Cliente Lampa')
    const equis = screen.getByRole('button', { name: 'Quitar foto' })
    expect(equis.closest('article')).toBeNull()
    expect(equis.closest('section')).not.toBeNull()
    await usuario.click(equis)
    expect(
      await screen.findByRole('heading', { name: '¿Quitar esta foto?' }),
    ).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(quitar).not.toHaveBeenCalled()
    expect(screen.getByText('Cliente Lampa')).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: '¿Quitar esta foto?' }),
    ).not.toBeInTheDocument()
  })

  it('cerrar el diálogo deja la foto y no llama al servidor', async () => {
    const usuario = userEvent.setup()
    listar.mockResolvedValue({ ok: true, resultado: [fotoPago] })
    render(<TableroWhatsApp />)
    await screen.findByText('Cliente Lampa')
    await usuario.click(screen.getByRole('button', { name: 'Quitar foto' }))
    await screen.findByRole('heading', { name: '¿Quitar esta foto?' })
    await usuario.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(quitar).not.toHaveBeenCalled()
    expect(screen.getByText('Cliente Lampa')).toBeInTheDocument()
  })

  it('con varias fotos cada una tiene su X y quitar la cotización deja el pago', async () => {
    const usuario = userEvent.setup()
    const cotiza = {
      ...fotoPago,
      id: 'wamid.cotiza',
      estado: 'no_es_pago',
      timestampUnix: 1_700_000_100,
    }
    const pago = { ...fotoPago, id: 'wamid.pago', timestampUnix: 1_700_000_000 }
    listar.mockResolvedValue({ ok: true, resultado: [cotiza, pago] })
    render(<TableroWhatsApp />)
    await screen.findByText('Cliente Lampa')
    expect(
      screen.queryByRole('button', { name: 'Quitar foto' }),
    ).not.toBeInTheDocument()
    const equis = screen.getAllByRole('button', { name: /Quitar foto de / })
    expect(equis).toHaveLength(2)
    expect(equis[0]?.closest('article')).not.toBeNull()
    const fotos = await screen.findAllByRole('button', {
      name: 'Foto recibida',
    })
    await usuario.click(fotos[0]!)
    expect(
      screen.queryByRole('heading', { name: '¿Quitar esta foto?' }),
    ).not.toBeInTheDocument()
    expect(quitar).not.toHaveBeenCalled()
    await usuario.click(equis[0]!)
    await screen.findByRole('heading', { name: '¿Quitar esta foto?' })
    listar.mockResolvedValue({ ok: true, resultado: [pago] })
    await usuario.click(screen.getByRole('button', { name: 'Quitar' }))
    await waitFor(() => {
      expect(quitar).toHaveBeenCalledWith({ data: { fotoId: 'wamid.cotiza' } })
    })
    expect(await screen.findByText('Cliente Lampa')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Es pago' })).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'No es pago' }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Es pago' })).toHaveLength(1)
    expect(
      screen.getByRole('button', { name: 'Quitar foto' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Quitar foto de / }),
    ).not.toBeInTheDocument()
  })

  it('quitar la última foto visible saca el grupo del cliente', async () => {
    const usuario = userEvent.setup()
    listar.mockResolvedValue({ ok: true, resultado: [fotoPago] })
    render(<TableroWhatsApp />)
    await screen.findByText('Cliente Lampa')
    await usuario.click(screen.getByRole('button', { name: 'Quitar foto' }))
    listar.mockResolvedValue({ ok: true, resultado: [] })
    await usuario.click(screen.getByRole('button', { name: 'Quitar' }))
    expect(
      await screen.findByText('Todavía no llegaron fotos de WhatsApp'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Cliente Lampa')).not.toBeInTheDocument()
  })

  it('en un cliente con varias fotos, la procesada no lleva X y la otra sí', async () => {
    const procesada = {
      ...fotoPago,
      id: 'wamid.hecha',
      procesada: true,
      timestampUnix: 1_700_000_200,
    }
    const pendiente = {
      ...fotoPago,
      id: 'wamid.pendiente',
      timestampUnix: 1_700_000_100,
    }
    listar.mockResolvedValue({ ok: true, resultado: [procesada, pendiente] })
    render(<TableroWhatsApp />)
    await screen.findByText('Cliente Lampa')
    expect(screen.getByText(/procesada/)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Quitar foto' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: /Quitar foto de / }),
    ).toHaveLength(1)
  })

  it('el jefe no ve la X para quitar fotos', async () => {
    rolActual = 'jefe'
    listar.mockResolvedValue({ ok: true, resultado: [fotoPago] })
    render(<TableroWhatsApp />)
    await screen.findByText('Cliente Lampa')
    expect(
      screen.queryByRole('button', { name: 'Quitar foto' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Quitar foto/ }),
    ).not.toBeInTheDocument()
  })
})
