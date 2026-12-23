import { useCallback, useEffect, useRef, useState } from 'react'
import { limaDateString } from '../../domain/escaner/fecha-lima.ts'
import { usarSesion } from '../sesion/almacen.ts'
import { usarNotificaciones } from '../notificaciones/almacen.ts'
import { ListaPagosRecibidos } from './lista-pagos-recibidos.tsx'
import type { FiltroDeTienda } from './lista-pagos-recibidos.tsx'
import {
  confirmarVinculoFn,
  listarPagosRecibidosFn,
  rechazarVinculoFn,
  vincularCobroAManoFn,
} from './conciliacion.funciones.ts'
import type {
  FilaDePagoRecibido,
  VentaVisible,
} from '../../domain/conciliacion/listado.ts'

export const LIMITE_LECTURA_PAGOS_MS = 8_000

function esFila(valor: unknown): valor is FilaDePagoRecibido {
  return (
    typeof valor === 'object' &&
    valor !== null &&
    'id' in valor &&
    'vinculo' in valor
  )
}

function esVenta(valor: unknown): valor is VentaVisible {
  return typeof valor === 'object' && valor !== null && 'id' in valor
}

async function conLimite<T>(promesa: Promise<T>, ms: number): Promise<T> {
  let temporizador: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promesa,
      new Promise<T>((_, rechazar) => {
        temporizador = setTimeout(() => {
          rechazar(new Error('tiempo'))
        }, ms)
      }),
    ])
  } finally {
    if (temporizador !== undefined) clearTimeout(temporizador)
  }
}

export function PantallaPagosRecibidos() {
  const avisar = usarNotificaciones((s) => s.mostrar)
  const rol = usarSesion((s) => s.rol)
  const puedeFiltrarTienda = rol === 'jefe' || rol === 'administrador'
  const [fecha, setFecha] = useState(() => limaDateString(Date.now()))
  const [tienda, setTienda] = useState<FiltroDeTienda>('todas')
  const [busqueda, setBusqueda] = useState('')
  const [pagos, setPagos] = useState<FilaDePagoRecibido[]>([])
  const [ventas, setVentas] = useState<VentaVisible[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [claveCargada, setClaveCargada] = useState<string | null>(null)
  const generacion = useRef(0)

  const claveConsulta = `${fecha}|${puedeFiltrarTienda ? tienda : 'propia'}`

  const recargar = useCallback(async () => {
    const id = ++generacion.current
    setCargando(true)
    setError(null)
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { // pragma: allowlist secret
      if (generacion.current !== id) return
      setPagos([])
      setVentas([])
      setClaveCargada(null)
      setError('No se pudieron leer los pagos recibidos.')
      setCargando(false) // pragma: allowlist secret
      return
    }
    try {
      const sucursal =
        puedeFiltrarTienda && (tienda === 'lampa' || tienda === 'paruro')
          ? tienda
          : undefined
      const respuesta = await conLimite(
        listarPagosRecibidosFn({ data: { fecha, sucursal } }),
        LIMITE_LECTURA_PAGOS_MS,
      )
      if (generacion.current !== id) return
      if (!respuesta.ok || respuesta.resultado === undefined) {
        setPagos([])
        setVentas([])
        setClaveCargada(null)
        setError('No se pudieron leer los pagos recibidos.')
        return
      }
      const resultado = respuesta.resultado
      if (typeof resultado !== 'object' || resultado === null) {
        setPagos([])
        setVentas([])
        setClaveCargada(null)
        setError('No se pudieron leer los pagos recibidos.')
        return
      }
      const pagosCrudos =
        'pagos' in resultado && Array.isArray(resultado.pagos)
          ? resultado.pagos
          : []
      const ventasCrudas =
        'ventas' in resultado && Array.isArray(resultado.ventas)
          ? resultado.ventas
          : []
      setPagos(pagosCrudos.filter(esFila))
      setVentas(ventasCrudas.filter(esVenta))
      setClaveCargada(claveConsulta)
    } catch {
      if (generacion.current !== id) return
      setPagos([])
      setVentas([])
      setClaveCargada(null)
      setError('No se pudieron leer los pagos recibidos.')
    } finally {
      if (generacion.current === id) setCargando(false) // pragma: allowlist secret
    }
  }, [claveConsulta, fecha, puedeFiltrarTienda, tienda])

  useEffect(() => {
    setPagos([])
    setVentas([])
    setClaveCargada(null)
    void recargar()
  }, [recargar])

  const consultaAlDia = claveCargada === claveConsulta
  const pagosVisibles = consultaAlDia ? pagos : []
  const ventasVisibles = consultaAlDia ? ventas : []

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-4">
      <div>
        <h1 className="text-cabecera font-bold">Pagos recibidos</h1>
        <p className="text-sm text-desvaida">
          El cruce solo propone; caja confirma o vincula.
        </p>
      </div>
      <ListaPagosRecibidos
        pagos={pagosVisibles}
        ventas={ventasVisibles}
        fecha={fecha}
        onCambiarFecha={setFecha}
        busqueda={busqueda}
        onCambiarBusqueda={setBusqueda}
        cargando={cargando}
        error={error}
        onReintentar={() => {
          void recargar()
        }}
        mostrarSucursal={puedeFiltrarTienda}
        filtroTienda={puedeFiltrarTienda ? tienda : undefined}
        onCambiarFiltroTienda={puedeFiltrarTienda ? setTienda : undefined}
        onConfirmar={async (paymentId) => {
          const respuesta = await confirmarVinculoFn({ data: { paymentId } })
          if (!respuesta.ok) {
            avisar({ tono: 'error', mensaje: 'No se pudo confirmar el vínculo.' })
            return
          }
          avisar({ tono: 'exito', mensaje: 'Vínculo confirmado.' })
          await recargar()
        }}
        onRechazar={async (paymentId) => {
          const respuesta = await rechazarVinculoFn({ data: { paymentId } })
          if (!respuesta.ok) {
            avisar({ tono: 'error', mensaje: 'No se pudo rechazar la propuesta.' })
            return
          }
          avisar({ tono: 'info', mensaje: 'Propuesta rechazada.' })
          await recargar()
        }}
        onVincular={async (paymentId, ventaId) => {
          const respuesta = await vincularCobroAManoFn({
            data: { paymentId, ventaId },
          })
          if (!respuesta.ok) {
            avisar({ tono: 'error', mensaje: 'No se pudo vincular a mano.' })
            return
          }
          avisar({ tono: 'exito', mensaje: 'Pago vinculado a la venta.' })
          await recargar()
        }}
      />
    </div>
  )
}
