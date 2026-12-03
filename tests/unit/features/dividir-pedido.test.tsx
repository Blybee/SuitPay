import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usarCaptura } from '../../../src/features/captura/estado.ts'
import { DividirPedido } from '../../../src/features/pedido/dividir.tsx'
import {
  olvidarOtroSlotEnMemoria,
  usarPedido,
} from '../../../src/features/pedido/almacen.ts'
import type { LineaDePedido } from '../../../src/domain/totales/calculo.ts'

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

function Harness({
  lineasDelPedido,
}: {
  readonly lineasDelPedido: readonly LineaDePedido[]
}) {
  const [abierto, setAbierto] = useState(false)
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
  })

  it('confirmar llama al almacén con la cantidad que se queda', async () => {
    const usuario = userEvent.setup()
    const partir = vi.fn().mockReturnValue({
      ok: true,
      totalPropio: 740,
      totalAjeno: 2_110,
    })
    usarPedido.setState({ partirHaciaElOtroSlot: partir })
    render(<Harness lineasDelPedido={lineas} />)

    await usuario.click(screen.getByRole('button', { name: 'Dividir' }))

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
    expect(screen.getByRole('status')).toHaveTextContent(
      'Pedido dividido. Este workspace se queda con 7.40. El otro abre con 21.10, como nota de venta.',
    )
  })

  it('cancelar no llama al almacén', async () => {
    const usuario = userEvent.setup()
    const partir = vi.fn()
    usarPedido.setState({ partirHaciaElOtroSlot: partir })
    render(<Harness lineasDelPedido={lineas} />)

    await usuario.click(screen.getByRole('button', { name: 'Dividir' }))
    const pega = screen.getByRole('group', { name: 'Reparto de PEGAMENTO' })
    await usuario.click(within(pega).getByRole('radio', { name: 'Se va' }))
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(partir).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('muestra el aviso y no mueve líneas si el otro workspace está ocupado', async () => {
    const usuario = userEvent.setup()
    const pedido = usarPedido.getState()
    pedido.agregarLinea(lineas[0]!)
    pedido.abrirSegundo()
    pedido.agregarLinea(lineas[1]!)
    pedido.conmutarSlot()

    render(<Harness lineasDelPedido={[lineas[0]!]} />)
    await usuario.click(screen.getByRole('button', { name: 'Dividir' }))

    expect(screen.getByRole('status')).toHaveTextContent(
      'El otro workspace ya tiene líneas. Vacía ese pedido antes de dividir.',
    )
    expect(usarPedido.getState().slotActivo).toBe(1)
    expect(usarPedido.getState().lineas[0]?.cantidad).toBe(10)
    usarPedido.getState().conmutarSlot()
    expect(usarPedido.getState().lineas[0]?.codigo).toBe('PEGA')
  })
})
