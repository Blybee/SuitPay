import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AvisoDeCruce } from '../../../src/domain/sire/cruce.ts'
import type { FilaRvie } from '../../../src/domain/sire/rvie.ts'
import { PanelSire } from '../../../src/features/sire/panel.tsx'
import { CLAVE_SESION_DEMO } from '../../../src/features/sire/sireDemo.ts'
import {
  avisosSireFn,
  consultarTicketSireFn,
  exportarRvieFn,
  guardarCredencialesSireFn,
  guardarProveedorSireFn,
  probarConexionSireFn,
  importarRceFn,
  importarRvieFn,
  leerRceFn,
  leerRvieFn,
  pedirRceFn,
  pedirRvieFn,
  verCredencialesSireFn,
} from '../../../src/features/sire/sire.funciones.ts'

vi.mock('../../../src/features/sire/sire.funciones.ts', () => ({
  leerRvieFn: vi.fn(),
  leerRceFn: vi.fn(),
  avisosSireFn: vi.fn(),
  verCredencialesSireFn: vi.fn(),
  guardarCredencialesSireFn: vi.fn(),
  probarConexionSireFn: vi.fn(),
  importarRvieFn: vi.fn(),
  importarRceFn: vi.fn(),
  pedirRvieFn: vi.fn(),
  pedirRceFn: vi.fn(),
  consultarTicketSireFn: vi.fn(),
  exportarRvieFn: vi.fn(),
  guardarProveedorSireFn: vi.fn(),
}))

const leerVentas = vi.mocked(leerRvieFn)
const leerCompras = vi.mocked(leerRceFn)
const avisos = vi.mocked(avisosSireFn)
const pedirVentas = vi.mocked(pedirRvieFn)
const verCredenciales = vi.mocked(verCredencialesSireFn)

const TEXTO_VACIO = 'Sube el archivo de propuesta o pídela a SUNAT.'
const TEXTO_DIFERENCIAS = 'Sin diferencias en este periodo.'
const TEXTO_SUNAT =
  'SUNAT no respondió la propuesta. Se puede volver a pedir más tarde.'
const DESCRIPCION =
  'Cruza la propuesta de SUNAT con lo emitido aquí. SuitPay no declara ni sube el registro.'

const AVISO: AvisoDeCruce = {
  libro: 'rvie',
  periodo: '2026-03',
  tipoComprobante: '01',
  serie: 'F001',
  numero: '15',
  codigo: 'igv',
  texto: 'El IGV no coincide',
  sunat: '19.00',
  suitpay: '18.00',
  diferencia: '1.00',
  documento: '20100070970',
  nombreTercero: 'CLIENTE EJEMPLO',
  cuenta: 1,
}

function propuestaConFila(): Awaited<ReturnType<typeof leerRvieFn>> {
  const fila = {
    serie: 'F001',
    numero: '15',
    nombreCliente: 'CLIENTE EJEMPLO',
    fechaEmision: '15/03/2026',
    totalCentimos: 11_800,
  } as FilaRvie
  return {
    ok: true,
    valor: {
      periodo: '2026-03',
      origen: 'archivo',
      importadoEn: '2026-03-15T15:00:00.000Z',
      importadoPor: 'admin',
      filas: [fila],
      ticket: null,
      pendiente: false, // pragma: allowlist secret
    },
  }
}

describe('Panel SIRE', () => {
  beforeEach(() => {
    sessionStorage.removeItem(CLAVE_SESION_DEMO)
    vi.mocked(probarConexionSireFn).mockClear()
    leerVentas.mockResolvedValue({ ok: true, valor: null })
    leerCompras.mockResolvedValue({ ok: true, valor: null })
    avisos.mockResolvedValue({ ok: true, valor: [] })
    pedirVentas.mockResolvedValue({ ok: true, valor: undefined })
    verCredenciales.mockResolvedValue({
      ok: true,
      valor: {
        configurada: false, // pragma: allowlist secret
        actualizadaEn: null,
        ruc: '20100070970',
        razonSocial: 'EMPRESA EJEMPLO',
        versionEmpresa: 1,
      },
    })
    vi.mocked(pedirRceFn).mockResolvedValue({ ok: true, valor: undefined })
    vi.mocked(guardarCredencialesSireFn).mockResolvedValue({
      ok: true,
      valor: undefined,
    })
    vi.mocked(importarRvieFn).mockResolvedValue({ ok: true, valor: undefined })
    vi.mocked(importarRceFn).mockResolvedValue({ ok: true, valor: undefined })
    vi.mocked(consultarTicketSireFn).mockResolvedValue({
      ok: true,
      valor: undefined,
    })
    vi.mocked(exportarRvieFn).mockResolvedValue({ ok: true, valor: undefined })
    vi.mocked(guardarProveedorSireFn).mockResolvedValue({
      ok: true,
      valor: undefined,
    })
  })

  it('no deja la descripción bajo las migas y mete pestañas y filtros en la superficie', async () => {
    render(<PanelSire />)

    expect(await screen.findByText(TEXTO_VACIO)).toBeTruthy()
    expect(screen.queryByText(DESCRIPCION)).toBeNull()
    const titulo = screen.getByRole('heading', { name: 'SIRE', hidden: true })
    expect(titulo.className).toContain('sr-only')
    expect(titulo.tagName).toBe('H1')

    const controles = screen.getByTestId('controles-sire')
    expect(controles.className).toContain('rounded-2xl')
    expect(controles.className).toContain('bg-papel')
    expect(controles.className).toContain('border-borde')
    expect(controles.contains(screen.getByRole('tablist'))).toBe(true)
    expect(controles.contains(screen.getByLabelText('Periodo'))).toBe(true)
    expect(controles.contains(screen.getByLabelText('Buscar'))).toBe(true)
    expect(
      controles.contains(screen.getByRole('button', { name: 'Pedir a SUNAT' })),
    ).toBe(true)
    expect(
      controles.contains(screen.getByRole('button', { name: 'Exportar ZIP' })),
    ).toBe(true)
  })

  it('oculta el conteo del libro vacío y lo vuelve a mostrar al cargar, fallar o tener filas', async () => {
    const usuario = userEvent.setup()
    let soltarLectura: (
      valor: Awaited<ReturnType<typeof leerRvieFn>>,
    ) => void = () => undefined
    let soltarAvisos: (
      valor: Awaited<ReturnType<typeof avisosSireFn>>,
    ) => void = () => undefined
    leerVentas.mockReturnValue(
      new Promise((resolver) => {
        soltarLectura = resolver
      }),
    )
    avisos.mockReturnValue(
      new Promise((resolver) => {
        soltarAvisos = resolver
      }),
    )

    render(<PanelSire />)

    expect(await screen.findByTestId('resumen-cruce')).toHaveTextContent(
      'Cargando…',
    )
    expect(screen.getByTestId('conteo')).toHaveTextContent('—')
    expect(screen.queryByText(TEXTO_VACIO)).toBeNull()

    soltarLectura({ ok: true, valor: null })
    soltarAvisos({ ok: true, valor: [] })

    expect(await screen.findByText(TEXTO_VACIO)).toBeTruthy()
    expect(screen.queryByTestId('conteo')).toBeNull()
    expect(screen.queryByTestId('resumen-cruce')).toBeNull()
    expect(screen.queryByText('Sin cruce en este periodo')).toBeNull()
    expect(screen.queryByText('0 comprobantes')).toBeNull()

    await usuario.click(screen.getByRole('tab', { name: 'Compras (RCE)' }))
    expect(await screen.findByText(TEXTO_VACIO)).toBeTruthy()
    expect(screen.queryByTestId('conteo')).toBeNull()
    expect(screen.queryByText('0 comprobantes')).toBeNull()

    await usuario.click(screen.getByRole('tab', { name: 'Ventas (RVIE)' }))
    expect(await screen.findByText(TEXTO_VACIO)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Periodo'), {
      target: { value: '' },
    })
    expect(screen.getByTestId('resumen-cruce')).toHaveTextContent(
      'El periodo tiene que ser un mes.',
    )
    expect(screen.getByTestId('conteo')).toBeTruthy()
    expect(screen.queryByText(TEXTO_VACIO)).toBeNull()
  })

  it('con filas o con error de lectura muestra la franja y no el vacío', async () => {
    const usuario = userEvent.setup()
    leerVentas.mockResolvedValue({
      ok: false, // pragma: allowlist secret
      error: {
        codigo: 'fallo_inesperado',
        mensaje: 'No se pudo leer la propuesta.',
        reintentable: true,
      },
    })
    render(<PanelSire />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo leer la propuesta.',
    )
    expect(screen.getByTestId('resumen-cruce')).toHaveTextContent(
      'Sin cruce en este periodo',
    )
    expect(screen.getByTestId('conteo')).toHaveTextContent('0 comprobantes')
    expect(screen.queryByText(TEXTO_VACIO)).toBeNull()

    leerVentas.mockResolvedValue(propuestaConFila())
    avisos.mockResolvedValue({ ok: true, valor: [] })
    await usuario.click(screen.getByRole('tab', { name: 'Compras (RCE)' }))
    await usuario.click(screen.getByRole('tab', { name: 'Ventas (RVIE)' }))

    expect((await screen.findAllByText('F001-15')).length).toBeGreaterThan(0)
    expect(screen.getByTestId('conteo')).toHaveTextContent('1 comprobante')
    expect(screen.getByTestId('resumen-cruce')).toHaveTextContent(
      'Último cruce',
    )
    expect(screen.queryByText(TEXTO_VACIO)).toBeNull()
    expect(screen.queryByText('0 comprobantes')).toBeNull()
  })

  it('en Diferencias vacía usa EstadoVacio y no repite «Sin diferencias»', async () => {
    const usuario = userEvent.setup()
    render(<PanelSire />)
    await usuario.click(
      await screen.findByRole('tab', { name: 'Diferencias del cruce' }),
    )

    expect(await screen.findByRole('status')).toHaveTextContent(
      TEXTO_DIFERENCIAS,
    )
    expect(screen.getAllByText(TEXTO_DIFERENCIAS)).toHaveLength(1)
    expect(screen.queryByTestId('conteo')).toBeNull()
    expect(screen.queryByText('Sin diferencias', { exact: true })).toBeNull()

    avisos.mockResolvedValue({
      ok: false, // pragma: allowlist secret
      error: {
        codigo: 'fallo_inesperado',
        mensaje: 'No se pudieron leer las diferencias.',
        reintentable: true,
      },
    })
    await usuario.click(screen.getByRole('tab', { name: 'Ventas (RVIE)' }))
    await usuario.click(
      screen.getByRole('tab', { name: 'Diferencias del cruce' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudieron leer las diferencias.',
    )
    expect(screen.getByTestId('conteo')).toHaveTextContent('Sin diferencias')
    expect(screen.queryByText(TEXTO_DIFERENCIAS)).toBeNull()
  })

  it('en Diferencias con avisos cuenta y no muestra el vacío', async () => {
    const usuario = userEvent.setup()
    avisos.mockResolvedValue({ ok: true, valor: [AVISO] })
    render(<PanelSire />)
    await usuario.click(
      await screen.findByRole('tab', { name: 'Diferencias del cruce' }),
    )

    expect(await screen.findByTestId('conteo')).toHaveTextContent(
      '1 diferencia en 1 comprobante',
    )
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByText(TEXTO_DIFERENCIAS)).toBeNull()
    expect(screen.getAllByText('IGV').length).toBeGreaterThan(0)
  })

  it('centra Credenciales y el aviso de SUNAT en el mismo ancho', async () => {
    const usuario = userEvent.setup()
    verCredenciales.mockResolvedValue({
      ok: false, // pragma: allowlist secret
      error: {
        codigo: 'sire_no_disponible',
        mensaje: TEXTO_SUNAT,
        reintentable: true,
      },
    })
    render(<PanelSire />)
    await usuario.click(
      await screen.findByRole('tab', { name: 'Credenciales SOL' }),
    )

    const seccion = await screen.findByRole('region', {
      name: 'Credenciales SOL',
    })
    expect(seccion.className).toContain('mx-auto')
    expect(seccion.className).toContain('w-full')
    expect(seccion.className).toContain('max-w-xl')

    const superficie = within(seccion).getByTestId('superficie-credenciales')
    expect(superficie.className).toBe(
      'flex flex-col gap-4 rounded-3xl border border-borde bg-papel p-6',
    )
    expect(
      within(superficie).getByText(
        'En SOL, la URI es «MIGE RCE y RVIE - SIRE» y el alcance es Desktop.',
      ),
    ).toBeTruthy()
    expect(within(superficie).getByLabelText('Usuario SOL')).toBeTruthy()
    expect(superficie.contains(screen.getByRole('tablist'))).toBe(false) // pragma: allowlist secret

    const controles = screen.getByTestId('controles-sire')
    expect(controles.contains(screen.getByRole('tablist'))).toBe(true)
    expect(within(controles).queryByLabelText('Periodo')).toBeNull()

    const alerta = await within(seccion).findByRole('alert')
    expect(alerta).toHaveTextContent(TEXTO_SUNAT)
    expect(
      within(alerta).getByRole('button', { name: 'Reintentar' }),
    ).toBeTruthy()
    expect(alerta.className).not.toContain('mx-auto')
    expect(alerta.className).not.toContain('max-w-xl')
    expect(alerta.className).toContain('w-full')
    expect(seccion.contains(alerta)).toBe(true)
    expect(superficie.contains(alerta)).toBe(false) // pragma: allowlist secret
  })

  it('al pedir la propuesta, el aviso de SUNAT ocupa el ancho del libro', async () => {
    const usuario = userEvent.setup()
    pedirVentas.mockResolvedValue({
      ok: false, // pragma: allowlist secret
      error: {
        codigo: 'sire_no_disponible',
        mensaje: TEXTO_SUNAT,
        reintentable: true,
      },
    })
    render(<PanelSire />)
    expect(await screen.findByText(TEXTO_VACIO)).toBeTruthy()

    await usuario.click(screen.getByRole('button', { name: 'Pedir a SUNAT' }))

    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent(TEXTO_SUNAT)
    expect(alerta.className).toContain('w-full')
    expect(alerta.className).not.toContain('mx-auto')
    expect(alerta.className).not.toContain('max-w-xl')
    const ventas = screen.getByRole('region', { name: 'Ventas' })
    expect(ventas.contains(alerta)).toBe(true)
    expect(ventas.className).not.toContain('max-w-xl')
    expect(
      within(alerta).getByRole('button', { name: 'Reintentar' }),
    ).toBeEnabled()
    expect(screen.queryByText(TEXTO_VACIO)).toBeNull()
    expect(screen.getByTestId('resumen-cruce')).toBeTruthy()
  })

  it('Probar conexión queda apagado hasta que hay credenciales guardadas', async () => {
    const usuario = userEvent.setup()
    const probar = vi.mocked(probarConexionSireFn)
    render(<PanelSire />)
    await usuario.click(
      await screen.findByRole('tab', { name: 'Credenciales SOL' }),
    )
    expect(await screen.findByText('Sin credenciales')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Probar conexión' }),
    ).toBeDisabled()
    expect(probar).not.toHaveBeenCalled()
  })

  it('Probar conexión muestra el texto fijo y no el valor que venga en la respuesta', async () => {
    const usuario = userEvent.setup()
    verCredenciales.mockResolvedValue({
      ok: true,
      valor: {
        configurada: true,
        actualizadaEn: '2026-03-01T00:00:00.000Z',
        ruc: '20100070970',
        razonSocial: 'EMPRESA EJEMPLO',
        versionEmpresa: 1,
      },
    })
    const probar = vi.mocked(probarConexionSireFn)
    probar.mockResolvedValue({
      ok: true,
      valor: Object.assign(
        { conectado: true as const },
        { access_token: 'TOKEN-QUE-NO-DEBE-VERSE' },
      ),
    })
    render(<PanelSire />)
    await usuario.click(
      await screen.findByRole('tab', { name: 'Credenciales SOL' }),
    )
    expect(await screen.findByText(/Configurada/)).toBeTruthy()
    await usuario.click(screen.getByRole('button', { name: 'Probar conexión' }))
    expect(probar).toHaveBeenCalledTimes(1)
    expect(await screen.findByTestId('resultado-conexion')).toHaveTextContent(
      'SUNAT aceptó la conexión.',
    )
    expect(document.body.textContent).not.toContain('TOKEN-QUE-NO-DEBE-VERSE')
  })

  it('Probar conexión muestra el alcance Desktop cuando SUNAT responde eso', async () => {
    const usuario = userEvent.setup()
    verCredenciales.mockResolvedValue({
      ok: true,
      valor: {
        configurada: true,
        actualizadaEn: '2026-03-01T00:00:00.000Z',
        ruc: '20100070970',
        razonSocial: 'EMPRESA EJEMPLO',
        versionEmpresa: 1,
      },
    })
    vi.mocked(probarConexionSireFn).mockResolvedValue({
      ok: false, // pragma: allowlist secret
      error: {
        codigo: 'sire_alcance_desktop',
        mensaje: 'La aplicación en SUNAT SOL debe tener alcance Desktop.',
        reintentable: false, // pragma: allowlist secret
      },
    })
    render(<PanelSire />)
    await usuario.click(
      await screen.findByRole('tab', { name: 'Credenciales SOL' }),
    )
    expect(await screen.findByText(/Configurada/)).toBeTruthy()
    await usuario.click(screen.getByRole('button', { name: 'Probar conexión' }))
    expect(await screen.findByTestId('resultado-conexion')).toHaveTextContent(
      'La aplicación en SUNAT SOL debe tener alcance Desktop.',
    )
    expect(screen.queryByText('SUNAT aceptó la conexión.')).toBeNull()
  })

  it('la demostración no llama al servidor al probar la conexión', async () => {
    const usuario = userEvent.setup()
    const probar = vi.mocked(probarConexionSireFn)
    render(<PanelSire demo="1" />)
    await usuario.click(
      await screen.findByRole('tab', { name: 'Credenciales SOL' }),
    )
    await usuario.click(screen.getByRole('button', { name: 'Probar conexión' }))
    expect(probar).not.toHaveBeenCalled()
    expect(await screen.findByTestId('resultado-conexion')).toHaveTextContent(
      'La demostración no consulta SUNAT.',
    )
  })

  it('un 401 de alcance lleva a Credenciales desde el libro', async () => {
    const usuario = userEvent.setup()
    pedirVentas.mockResolvedValue({
      ok: false, // pragma: allowlist secret
      error: {
        codigo: 'sire_alcance_desktop',
        mensaje: 'La aplicación en SUNAT SOL debe tener alcance Desktop.',
        reintentable: false, // pragma: allowlist secret
      },
    })
    render(<PanelSire />)
    await usuario.click(screen.getByRole('button', { name: 'Pedir a SUNAT' }))
    expect(
      await screen.findByRole('button', { name: 'Revisar credenciales SOL' }),
    ).toBeTruthy()
  })
})
