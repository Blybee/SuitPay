import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usarCaptura } from '../../../src/features/captura/estado.ts'
import {
  DividirPedido,
  mensajeSiNoSePuedeDividir,
} from '../../../src/features/pedido/dividir.tsx'
import { mostrarNotificacion } from '../../../src/features/notificaciones/almacen.ts'
import {
  olvidarOtroSlotEnMemoria,
  usarPedido,
} from '../../../src/features/pedido/almacen.ts'
import type { LineaDePedido } from '../../../src/domain/totales/calculo.ts'

vi.mock('../../../src/features/notificaciones/almacen.ts', () => ({
  mostrarNotificacion: vi.fn(() => 'aviso'),
}))

const partirReal = usarPedido.getState().partirHaciaElOtroSlot

const lineas: readonly LineaDePedido[] = [
  {
    codigo: 'CODO',
    descripcion: 'CODO 1/2',
    unidad: 'NIU',
    cantidad: 10,
    precio: 180,
  },
  {
    codigo: 'PEGA',
    descripcion: 'PEGAMENTO',
    unidad: 'NIU',
    cantidad: 1,
    precio: 850,
  },
  {
    codigo: 'TEE',
    descripcion: 'TEE 3/4',
    unidad: 'NIU',
    cantidad: 2,
    precio: 100,
  },
]

function Panel({
  lineasDelPedido,
}: {
  readonly lineasDelPedido: readonly LineaDePedido[]
}) {
  const [abierto, setAbierto] = useState(true)
  return (
    <DividirPedido
      lineas={lineasDelPedido}
      abierto={abierto}
      onAbierto={setAbierto}
    />
  )
}

function reiniciar(): void {
  olvidarOtroSlotEnMemoria()
  usarCaptura.getState().cancelar()
  usarPedido.setState({
    partirHaciaElOtroSlot: partirReal,
    lineas: [],
    cliente: null,
    tipoDocumento: 'nota_venta',
    cotizacionId: null,
    capturaId: null,
    generacionPedido: null,
    fechasDeuda: null,
    claveIdempotencia: null,
    comprobanteOrigenId: null,
    comprobanteOrigenEtiqueta: null,
    modoCotizacion: false,
    restaurando: false,
    slotActivo: 1,
    segundoAbierto: false,
  })
}

describe('Dividir en el mostrador', () => {
  afterEach(() => {
    reiniciar()
    vi.mocked(mostrarNotificacion).mockClear()
  })

  it('cerrado no deja botón, ayuda ni aviso en el scroll', () => {
    render(
      <DividirPedido
        lineas={lineas}
        abierto={false}
        onAbierto={() => undefined}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Dividir' })).toBeNull()
    expect(screen.queryByText(/Parte líneas enteras/)).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('confirmar llama al almacén y avisa con un toast', async () => {
    const usuario = userEvent.setup()
    const partir = vi.fn().mockReturnValue({
      ok: true,
      totalPropio: 740,
      totalAjeno: 2_110,
    })
    usarPedido.setState({ partirHaciaElOtroSlot: partir })
    render(<Panel lineasDelPedido={lineas} />)

    const codo = screen.getByRole('group', { name: 'Reparto de CODO 1/2' })
    await usuario.click(within(codo).getByRole('radio', { name: 'Partir' }))
    await usuario.type(
      screen.getByLabelText('Cantidad que se queda de CODO 1/2'),
      '3',
    )

    const pega = screen.getByRole('group', { name: 'Reparto de PEGAMENTO' })
    await usuario.click(within(pega).getByRole('radio', { name: 'Se va' }))

    expect(screen.getByLabelText('Total que se queda')).toHaveTextContent(
      '7.40',
    )
    expect(screen.getByLabelText('Total que se va')).toHaveTextContent('21.10')

    await usuario.click(
      screen.getByRole('button', { name: 'Confirmar división' }),
    )

    expect(partir).toHaveBeenCalledTimes(1)
    expect(partir).toHaveBeenCalledWith([
      { codigo: 'CODO', seQueda: 3 },
      { codigo: 'PEGA', seQueda: 0 },
      { codigo: 'TEE', seQueda: 2 },
    ])
    expect(mostrarNotificacion).toHaveBeenCalledWith({
      tono: 'exito',
      titulo: 'Pedido dividido',
      mensaje:
        'Este workspace se queda con 7.40. El otro abre con 21.10, como nota de venta.',
    })
    expect(screen.queryByText(/Pedido dividido/)).toBeNull()
  })

  it('cancelar no llama al almacén', async () => {
    const usuario = userEvent.setup()
    const partir = vi.fn()
    usarPedido.setState({ partirHaciaElOtroSlot: partir })
    render(<Panel lineasDelPedido={lineas} />)

    const pega = screen.getByRole('group', { name: 'Reparto de PEGAMENTO' })
    await usuario.click(within(pega).getByRole('radio', { name: 'Se va' }))
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(partir).not.toHaveBeenCalled()
    expect(mostrarNotificacion).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('no mueve líneas si el otro workspace está ocupado', () => {
    const pedido = usarPedido.getState()
    pedido.agregarLinea(lineas[0]!)
    pedido.abrirSegundo()
    pedido.agregarLinea(lineas[1]!)
    pedido.conmutarSlot()

    expect(mensajeSiNoSePuedeDividir(1)).toBe(
      'El otro workspace ya tiene líneas. Vacía ese pedido antes de dividir.',
    )
    expect(usarPedido.getState().slotActivo).toBe(1)
    expect(usarPedido.getState().lineas[0]?.cantidad).toBe(10)
    usarPedido.getState().conmutarSlot()
    expect(usarPedido.getState().lineas[0]?.codigo).toBe('PEGA')
  })
})
