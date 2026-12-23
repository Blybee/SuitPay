import { Link } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { usarSesion } from '../sesion/almacen.ts'
import { usarNotificaciones } from '../notificaciones/almacen.ts'
import { etiquetaDeOrigen } from '../../domain/escaner/etiquetas-cobro.ts'
import { Boton, Campo, Etiqueta } from '../../ui/componentes/primitivas.tsx'
import { CampoFecha } from '../../ui/componentes/CampoFecha.tsx'
import { Selector } from '../../ui/componentes/Selector.tsx'
import { sucursalDeConsultaDelMonitor } from '../../domain/escaner/roles.ts'
import { fechaLimaHoy, escucharCobros } from './escuchar-cobros.ts'
import type { CobroDelDia } from './escuchar-cobros.ts'
import {
  borrarCobroFn,
  leerSucursalDeCajaFn,
} from './escaner.funciones.ts'

export function PantallaMonitorEscaner() {
  const rol = usarSesion((s) => s.rol)
  const [sucursal, setSucursal] = useState<'lampa' | 'paruro' | ''>('')
  const [fecha, setFecha] = useState(fechaLimaHoy())
  const [busqueda, setBusqueda] = useState('')
  const [cobros, setCobros] = useState<CobroDelDia[]>([])
  const avisar = usarNotificaciones((s) => s.mostrar)

  useEffect(() => {
    void leerSucursalDeCajaFn().then((respuesta) => {
      const valor =
        respuesta.ok &&
        respuesta.resultado &&
        typeof respuesta.resultado === 'object' &&
        'sucursal' in respuesta.resultado
          ? (respuesta.resultado as { sucursal: unknown }).sucursal
          : null
      if (valor === 'lampa' || valor === 'paruro') setSucursal(valor)
    })
  }, [])

  const consulta = sucursalDeConsultaDelMonitor({ rol, sucursal })
  const sucursalConsulta = consulta.listo ? consulta.sucursal : undefined

  useEffect(() => {
    if (!consulta.listo) {
      setCobros([])
      return
    }
    return escucharCobros({
      fechas: [fecha],
      sucursal: sucursalConsulta,
      onDatos: setCobros,
      onError: () =>
        avisar({ tono: 'error', mensaje: 'No se pudieron leer los cobros.' }),
    })
  }, [fecha, consulta.listo, sucursalConsulta, avisar])

  const filtrados = useMemo(() => {
    const q = busqueda.trim()
    if (!q) return cobros
    return cobros.filter((cobro) => cobro.amount.toFixed(2).includes(q))
  }, [cobros, busqueda])

  const total = filtrados.reduce((suma, cobro) => suma + cobro.amount, 0)

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-cabecera font-bold">Monitor de cobros</h1>
          <p className="text-sm text-desvaida">
            Los cobros se conservan para conciliación.
          </p>
        </div>
        <Link
          to="/scanner"
          className="text-sm font-bold text-sello underline-offset-2 hover:underline"
        >
          Escáner
        </Link>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div>
          <Etiqueta htmlFor="fecha-monitor">Fecha</Etiqueta>
          <CampoFecha
            id="fecha-monitor"
            value={fecha}
            onChange={setFecha}
          />
        </div>
        {rol === 'cajero' ? null : (
          <Selector
            etiqueta="Sucursal"
            valor={sucursal === '' ? 'todas' : sucursal}
            onCambiar={(valor) =>
              setSucursal(valor === 'lampa' || valor === 'paruro' ? valor : '')
            }
            opciones={[
              { valor: 'todas', etiqueta: 'Todas' },
              { valor: 'lampa', etiqueta: 'Lampa' },
              { valor: 'paruro', etiqueta: 'Paruro' },
            ]}
          />
        )}
        <div>
          <Etiqueta htmlFor="buscar-monto">Monto</Etiqueta>
          <Campo
            id="buscar-monto"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>
        <p className="ml-auto font-mono text-cuerpo font-bold">
          S/ {total.toFixed(2)} · {filtrados.length}
        </p>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-borde bg-papel">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-borde text-desvaida">
              <th className="px-3 py-2">Hora</th>
              <th className="px-3 py-2">Medio</th>
              <th className="px-3 py-2">Código</th>
              <th className="px-3 py-2">Monto</th>
              <th className="px-3 py-2">Origen</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {filtrados.map((cobro) => (
              <tr key={cobro.id} className="border-b border-borde last:border-0">
                <td className="px-3 py-2">{cobro.paymentTime || '—'}</td>
                <td className="px-3 py-2">{cobro.paymentMethod}</td>
                <td className="px-3 py-2 font-mono">{cobro.transactionCode || '—'}</td>
                <td className="px-3 py-2 font-bold">S/ {cobro.amount.toFixed(2)}</td>
                <td className="px-3 py-2">{etiquetaDeOrigen(cobro.source)}</td>
                <td className="px-3 py-2">
                  {rol !== 'jefe' ? (
                    <Boton
                      tamano="compacto"
                      variante="peligro"
                      onClick={() =>
                        void borrarCobroFn({ data: { paymentId: cobro.id } })
                      }
                    >
                      Quitar
                    </Boton>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtrados.length === 0 ? (
          <p className="p-4 text-sm text-desvaida">No hay cobros para este filtro.</p>
        ) : null}
      </div>
    </div>
  )
}
