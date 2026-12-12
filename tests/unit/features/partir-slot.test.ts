import { afterEach, describe, expect, it, vi } from 'vitest'
import { usarCaptura } from '../../../src/features/captura/estado.ts'
import {
  olvidarOtroSlotEnMemoria,
  usarPedido,
} from '../../../src/features/pedido/almacen.ts'
import type { ClienteDelPedido } from '../../../src/features/pedido/almacen.ts'

const memoria = vi.hoisted(() => ({
  slots: new Map<string, unknown>(),
}))

vi.mock('../../../src/infra/local/pedido.ts', () => ({
  guardarPedidoEnSlot: async (slot: 1 | 2, pedido: unknown) => {
    memoria.slots.set(String(slot), structuredClone(pedido))
  },
  leerPedidoEnSlot: async (slot: 1 | 2) => {
    const valor = memoria.slots.get(String(slot))
    return valor === undefined ? undefined : structuredClone(valor)
  },
  guardarMetaDeSlots: async (meta: unknown) => {
    memoria.slots.set('meta', structuredClone(meta))
  },
  leerMetaDeSlots: async () => {
    const valor = memoria.slots.get('meta')
    return valor === undefined ? undefined : structuredClone(valor)
  },
  olvidarPedidoEnSlot: async (slot: 1 | 2) => {
    memoria.slots.delete(String(slot))
  },
}))

vi.mock('../../../src/infra/local/almacenes.ts', () => ({
  CLAVES: { pedidoEnCurso: 'pedido-en-curso' },
  leer: async () => undefined,
}))

const cliente: ClienteDelPedido = {
  tipoDocumento: 'DNI',
  numeroDocumento: '12345678',
  denominacion: 'Rosa Quispe',
}

function linea(
  codigo: string,
  cantidad: number,
  precio: number,
  descripcion = codigo,
) {
  return {
    codigo,
    descripcion,
    unidad: 'NIU',
    precio,
    cantidad,
  }
}

function reiniciar(): void {
  memoria.slots.clear()
  olvidarOtroSlotEnMemoria()
  usarCaptura.getState().cancelar()
  usarPedido.setState({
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

describe('partir hacia el otro slot', () => {
  afterEach(() => {
    reiniciar()
  })

  it('abrirSegundo sigue abriendo un workspace vacío', () => {
    usarPedido.getState().agregarLinea(linea('CODO', 10, 180, 'CODO 1/2'))
    usarPedido.getState().abrirSegundo()
    expect(usarPedido.getState().slotActivo).toBe(2)
    expect(usarPedido.getState().segundoAbierto).toBe(true)
    expect(usarPedido.getState().lineas).toEqual([])
    usarPedido.getState().conmutarSlot()
    expect(usarPedido.getState().lineas[0]?.codigo).toBe('CODO')
    expect(usarPedido.getState().lineas[0]?.cantidad).toBe(10)
  })

  it('no cambia nada si el otro workspace ya tiene líneas', () => {
    const pedido = usarPedido.getState()
    pedido.agregarLinea(linea('CODO', 10, 180))
    pedido.fijarTipoDocumento('factura')
    pedido.fijarCliente(cliente)
    pedido.fijarOrigen({ cotizacionId: 'cot-1' })
    pedido.reclamarClaveDeIdempotencia()
    const clave = usarPedido.getState().claveIdempotencia
    pedido.abrirSegundo()
    pedido.agregarLinea(linea('TEE', 1, 90))
    pedido.conmutarSlot()

    const resultado = usarPedido
      .getState()
      .partirHaciaElOtroSlot([{ codigo: 'CODO', seQueda: 3 }])

    expect(resultado).toEqual({ ok: false, motivo: 'destino_ocupado' })
    expect(usarPedido.getState().slotActivo).toBe(1)
    expect(usarPedido.getState().lineas.map((cada) => cada.codigo)).toEqual([
      'CODO',
    ])
    expect(usarPedido.getState().lineas[0]?.cantidad).toBe(10)
    expect(usarPedido.getState().tipoDocumento).toBe('factura')
    expect(usarPedido.getState().cotizacionId).toBe('cot-1')
    expect(usarPedido.getState().claveIdempotencia).toBe(clave)
    usarPedido.getState().conmutarSlot()
    expect(usarPedido.getState().slotActivo).toBe(2)
    expect(usarPedido.getState().lineas[0]?.codigo).toBe('TEE')
  })

  it('deja la parte propia en el slot activo y la ajena como nota de venta sin orígenes', () => {
    const pedido = usarPedido.getState()
    pedido.agregarLinea(linea('PEGA', 1, 850))
    pedido.agregarLinea(linea('CODO', 10, 180))
    pedido.fijarTipoDocumento('boleta')
    pedido.fijarModoCotizacion(true)
    pedido.fijarCliente(cliente)
    pedido.fijarOrigen({ cotizacionId: 'cot-9', capturaId: 'cap-1' })
    pedido.fijarComprobanteOrigen({ id: 'comp-1', etiqueta: 'B001-9' })
    pedido.reclamarClaveDeIdempotencia()

    const resultado = usarPedido.getState().partirHaciaElOtroSlot([
      { codigo: 'CODO', seQueda: 3 },
      { codigo: 'PEGA', seQueda: 0 },
    ])

    expect(resultado).toEqual({ ok: true, totalPropio: 540, totalAjeno: 2_110 })
    const activo = usarPedido.getState()
    expect(activo.slotActivo).toBe(1)
    expect(activo.segundoAbierto).toBe(true)
    expect(activo.tipoDocumento).toBe('boleta')
    expect(activo.modoCotizacion).toBe(true)
    expect(activo.cotizacionId).toBe('cot-9')
    expect(activo.capturaId).toBe('cap-1')
    expect(activo.comprobanteOrigenId).toBe('comp-1')
    expect(activo.claveIdempotencia).toBeNull()
    expect(activo.cliente).toEqual(cliente)
    expect(activo.lineas).toEqual([
      expect.objectContaining({ codigo: 'CODO', cantidad: 3, precio: 180 }),
    ])

    activo.conmutarSlot()
    const otro = usarPedido.getState()
    expect(otro.slotActivo).toBe(2)
    expect(otro.tipoDocumento).toBe('nota_venta')
    expect(otro.modoCotizacion).toBe(false)
    expect(otro.cotizacionId).toBeNull()
    expect(otro.capturaId).toBeNull()
    expect(otro.generacionPedido).toBeNull()
    expect(otro.fechasDeuda).toBeNull()
    expect(otro.comprobanteOrigenId).toBeNull()
    expect(otro.comprobanteOrigenEtiqueta).toBeNull()
    expect(otro.claveIdempotencia).toBeNull()
    expect(otro.cliente).toEqual(cliente)
    expect(otro.lineas).toEqual([
      expect.objectContaining({ codigo: 'CODO', cantidad: 7, precio: 180 }),
      expect.objectContaining({ codigo: 'PEGA', cantidad: 1, precio: 850 }),
    ])
  })

  it('abre el segundo workspace ya con líneas si estaba cerrado', () => {
    usarPedido.getState().agregarLinea(linea('CODO', 2, 100))
    usarPedido.getState().agregarLinea(linea('TEE', 1, 50))
    expect(usarPedido.getState().segundoAbierto).toBe(false)

    const resultado = usarPedido.getState().partirHaciaElOtroSlot([
      { codigo: 'TEE', seQueda: 1 },
      { codigo: 'CODO', seQueda: 0 },
    ])

    expect(resultado.ok).toBe(true)
    expect(usarPedido.getState().slotActivo).toBe(1)
    expect(usarPedido.getState().segundoAbierto).toBe(true)
    expect(usarPedido.getState().lineas[0]?.codigo).toBe('TEE')
    usarPedido.getState().conmutarSlot()
    expect(usarPedido.getState().lineas[0]?.codigo).toBe('CODO')
    expect(usarPedido.getState().tipoDocumento).toBe('nota_venta')
  })

  it('bloquea un pedido de vecino y una captura en revisión sin mover líneas', () => {
    usarPedido.getState().agregarLinea(linea('CODO', 4, 100))
    usarPedido.getState().agregarLinea(linea('TEE', 1, 50))
    usarPedido.getState().fijarOrigen({ generacionPedido: 0 })

    expect(
      usarPedido.getState().partirHaciaElOtroSlot([
        { codigo: 'CODO', seQueda: 1 },
        { codigo: 'TEE', seQueda: 0 },
      ]),
    ).toEqual({ ok: false, motivo: 'pedido_de_vecino' })
    expect(usarPedido.getState().lineas).toHaveLength(2)
    expect(usarPedido.getState().segundoAbierto).toBe(false)
    expect(
      usarPedido.getState().lineas.find((cada) => cada.codigo === 'CODO')
        ?.cantidad,
    ).toBe(4)

    usarPedido.getState().fijarOrigen({
      generacionPedido: null,
      fechasDeuda: [{ fecha: '2026-12-01', generacion: 1 }],
    })
    expect(usarPedido.getState().impedimentoParaPartir()).toBe(
      'pedido_de_vecino',
    )

    usarPedido.getState().fijarOrigen({
      generacionPedido: null,
      fechasDeuda: null,
    })
    usarCaptura.setState({ fase: 'revision' })
    expect(
      usarPedido.getState().partirHaciaElOtroSlot([
        { codigo: 'CODO', seQueda: 1 },
        { codigo: 'TEE', seQueda: 0 },
      ]),
    ).toEqual({ ok: false, motivo: 'captura_en_revision' })
    expect(
      usarPedido.getState().lineas.find((cada) => cada.codigo === 'CODO')
        ?.cantidad,
    ).toBe(4)
  })

  it('rechaza una mitad vacía sin abrir el otro slot', () => {
    usarPedido.getState().agregarLinea(linea('CODO', 4, 100))
    const resultado = usarPedido
      .getState()
      .partirHaciaElOtroSlot([{ codigo: 'CODO', seQueda: 4 }])
    expect(resultado).toEqual({ ok: false, motivo: 'mitad_vacia' })
    expect(usarPedido.getState().segundoAbierto).toBe(false)
    expect(usarPedido.getState().lineas[0]?.cantidad).toBe(4)
  })

  it('sobrevive a restaurar: el slot 2 sigue siendo nota de venta sin orígenes', async () => {
    const pedido = usarPedido.getState()
    pedido.agregarLinea(linea('PEGA', 1, 850))
    pedido.agregarLinea(linea('CODO', 10, 180))
    pedido.fijarTipoDocumento('factura')
    pedido.fijarCliente(cliente)
    pedido.fijarOrigen({ cotizacionId: 'cot-9' })
    pedido.partirHaciaElOtroSlot([
      { codigo: 'CODO', seQueda: 3 },
      { codigo: 'PEGA', seQueda: 0 },
    ])

    const guardado2 = memoria.slots.get('2') as {
      tipoDocumento: string
      cotizacionId: string | null
      lineas: { codigo: string; cantidad: number }[]
    }
    expect(guardado2.tipoDocumento).toBe('nota_venta')
    expect(guardado2.cotizacionId).toBeNull()
    expect(guardado2.lineas.map((cada) => cada.codigo)).toEqual([
      'CODO',
      'PEGA',
    ])

    olvidarOtroSlotEnMemoria()
    usarPedido.setState({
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
      restaurando: true,
      slotActivo: 1,
      segundoAbierto: false,
    })

    await usarPedido.getState().restaurar()

    expect(usarPedido.getState().restaurando).toBe(false)
    expect(usarPedido.getState().slotActivo).toBe(1)
    expect(usarPedido.getState().segundoAbierto).toBe(true)
    expect(usarPedido.getState().tipoDocumento).toBe('factura')
    expect(usarPedido.getState().cotizacionId).toBe('cot-9')
    expect(usarPedido.getState().lineas[0]).toMatchObject({
      codigo: 'CODO',
      cantidad: 3,
      precio: 180,
    })

    usarPedido.getState().conmutarSlot()
    expect(usarPedido.getState().tipoDocumento).toBe('nota_venta')
    expect(usarPedido.getState().cotizacionId).toBeNull()
    expect(usarPedido.getState().capturaId).toBeNull()
    expect(usarPedido.getState().claveIdempotencia).toBeNull()
    expect(usarPedido.getState().lineas.map((cada) => cada.cantidad)).toEqual([
      7, 1,
    ])
  })

  it('reiniciar el slot activo, como al guardar, no tumba el otro al recargar', async () => {
    const pedido = usarPedido.getState()
    pedido.agregarLinea(linea('PEGA', 1, 850))
    pedido.agregarLinea(linea('CODO', 10, 180))
    pedido.fijarTipoDocumento('factura')
    pedido.partirHaciaElOtroSlot([
      { codigo: 'CODO', seQueda: 3 },
      { codigo: 'PEGA', seQueda: 0 },
    ])

    usarPedido.getState().reiniciarSlotActivo()

    olvidarOtroSlotEnMemoria()
    usarPedido.setState({
      lineas: [
        {
          codigo: 'BASURA',
          descripcion: 'x',
          unidad: 'NIU',
          cantidad: 9,
          precio: 1,
        },
      ],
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
      restaurando: true,
      slotActivo: 1,
      segundoAbierto: false,
    })

    await usarPedido.getState().restaurar()

    expect(usarPedido.getState().slotActivo).toBe(1)
    expect(usarPedido.getState().segundoAbierto).toBe(true)
    expect(usarPedido.getState().lineas).toEqual([])
    usarPedido.getState().conmutarSlot()
    expect(usarPedido.getState().tipoDocumento).toBe('nota_venta')
    expect(usarPedido.getState().lineas.map((cada) => cada.codigo)).toEqual([
      'CODO',
      'PEGA',
    ])
    expect(usarPedido.getState().lineas[0]?.cantidad).toBe(7)
  })
})
