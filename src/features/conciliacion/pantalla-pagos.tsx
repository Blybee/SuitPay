import { useCallback, useEffect, useState } from 'react'
import { limaDateString } from '../../domain/escaner/fecha-lima.ts'
import { usarNotificaciones } from '../notificaciones/almacen.ts'
import { ListaPagosRecibidos } from './lista-pagos-recibidos.tsx'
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

export function PantallaPagosRecibidos() {
  const avisar = usarNotificaciones((s) => s.mostrar)
  const [fecha, setFecha] = useState(() => limaDateString(Date.now()))
  const [busqueda, setBusqueda] = useState('')
  const [pagos, setPagos] = useState<FilaDePagoRecibido[]>([])
  const [ventas, setVentas] = useState<VentaVisible[]>([])
  const [cargando, setCargando] = useState(true)

  const recargar = useCallback(async () => {
    setCargando(true)
    const respuesta = await listarPagosRecibidosFn({ data: { fecha } })
    setCargando(false) // pragma: allowlist secret
    if (!respuesta.ok || respuesta.resultado === undefined) {
      avisar({
        tono: 'error',
        mensaje: 'No se pudieron leer los pagos recibidos.',
      })
      return
    }
    const resultado = respuesta.resultado
    if (typeof resultado !== 'object' || resultado === null) return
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
  }, [avisar, fecha])

  useEffect(() => {
    void recargar()
  }, [recargar])

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3 px-3 py-3">
      <div>
        <h1 className="text-cabecera font-bold">Pagos recibidos</h1>
        <p className="text-sm text-desvaida">
          Cobros de la APK, el listener y el escáner. El cruce solo propone;
          confirmar o vincular lo hace caja.
        </p>
      </div>
      <ListaPagosRecibidos
        pagos={pagos}
        ventas={ventas}
        fecha={fecha}
        onCambiarFecha={setFecha}
        busqueda={busqueda}
        onCambiarBusqueda={setBusqueda}
        cargando={cargando}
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
