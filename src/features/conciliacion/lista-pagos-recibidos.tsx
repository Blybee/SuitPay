import { Loader2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { esMedioDigitalDeVenta } from '../../domain/conciliacion/medios.ts'
import { formatearImporte } from '../../domain/totales/calculo.ts'
import { Boton, Campo, Etiqueta } from '../../ui/componentes/primitivas.tsx'
import { Selector } from '../../ui/componentes/Selector.tsx'
import type {
  FilaDePagoRecibido,
  VentaVisible,
} from '../../domain/conciliacion/listado.ts'

export interface PropsDeListaPagosRecibidos {
  readonly pagos: readonly FilaDePagoRecibido[]
  readonly ventas: readonly VentaVisible[]
  readonly fecha: string
  readonly onCambiarFecha: (fecha: string) => void
  readonly busqueda: string
  readonly onCambiarBusqueda: (valor: string) => void
  readonly cargando?: boolean
  readonly onConfirmar: (paymentId: string) => Promise<void>
  readonly onRechazar: (paymentId: string) => Promise<void>
  readonly onVincular: (paymentId: string, ventaId: string) => Promise<void>
}

function etiquetaEstado(fila: FilaDePagoRecibido): string {
  if (fila.vinculo.estado === 'confirmado') return 'vinculado'
  if (fila.vinculo.estado === 'rechazado') return 'rechazado'
  if (fila.vinculo.ambiguo || fila.vinculo.certeza === 'ambigua') {
    return 'ambiguo'
  }
  if (fila.vinculo.estado === 'propuesto' && fila.vinculo.ventaPropuestaId) {
    return `propuesto · ${fila.vinculo.certeza ?? 'media'}`
  }
  return 'sin venta'
}

export function ListaPagosRecibidos({
  pagos,
  ventas,
  fecha,
  onCambiarFecha,
  busqueda,
  onCambiarBusqueda,
  cargando = false, // pragma: allowlist secret
  onConfirmar,
  onRechazar,
  onVincular,
}: PropsDeListaPagosRecibidos) {
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [ventaManual, setVentaManual] = useState<Record<string, string>>({})
  const [abierto, setAbierto] = useState<string | null>(null)

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    if (q === '') return pagos
    return pagos.filter((pago) => {
      const monto = pago.montoSoles.toFixed(2)
      return (
        monto.includes(q) ||
        pago.codigo.toLowerCase().includes(q) ||
        pago.medio.toLowerCase().includes(q) ||
        (pago.pagador ?? '').toLowerCase().includes(q) ||
        (pago.vinculo.ventaEtiqueta ?? '').toLowerCase().includes(q)
      )
    })
  }, [pagos, busqueda])

  async function correr(id: string, trabajo: () => Promise<void>) {
    setOcupado(id)
    try {
      await trabajo()
    } finally {
      setOcupado(null)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-nowrap items-end gap-2 overflow-x-auto">
        <div className="w-44 shrink-0">
          <Etiqueta htmlFor="fecha-pagos">Fecha</Etiqueta>
          <Campo
            id="fecha-pagos"
            type="date"
            value={fecha}
            onChange={(e) => onCambiarFecha(e.target.value)}
          />
        </div>
        <div className="min-w-32 flex-1">
          <Etiqueta htmlFor="buscar-pagos">Buscar</Etiqueta>
          <Campo
            id="buscar-pagos"
            value={busqueda}
            onChange={(e) => onCambiarBusqueda(e.target.value)}
            placeholder="monto, código, pagador"
          />
        </div>
        <p className="mb-2 shrink-0 font-mono text-sm font-bold">
          {filtrados.length}
        </p>
      </div>

      <div
        className="overflow-x-auto rounded-2xl border border-borde bg-papel"
        role="region"
        aria-label="Pagos recibidos"
      >
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead>
            <tr className="border-b border-borde text-desvaida">
              <th className="px-2 py-2">Hora</th>
              <th className="px-2 py-2">Medio</th>
              <th className="px-2 py-2">Monto</th>
              <th className="px-2 py-2">Código</th>
              <th className="px-2 py-2">Origen</th>
              <th className="px-2 py-2">Pagador</th>
              <th className="px-2 py-2">Sucursal</th>
              <th className="px-2 py-2">Verificación</th>
              <th className="px-2 py-2">Venta</th>
              <th className="px-2 py-2">Revisión</th>
            </tr>
          </thead>
          <tbody>
            {filtrados.map((pago) => {
              const enVuelo = ocupado === pago.id
              const puedeConfirmar =
                pago.vinculo.estado === 'propuesto' &&
                pago.vinculo.ventaPropuestaId !== null
              return (
                <tr
                  key={pago.id}
                  className="border-b border-borde align-top last:border-0"
                >
                  <td className="whitespace-nowrap px-2 py-2 font-mono">
                    {pago.hora || '—'}
                  </td>
                  <td className="px-2 py-2">{pago.medio || '—'}</td>
                  <td className="whitespace-nowrap px-2 py-2 font-bold">
                    S/ {pago.montoSoles.toFixed(2)}
                  </td>
                  <td className="px-2 py-2 font-mono">
                    {pago.codigo || '—'}
                  </td>
                  <td className="px-2 py-2">{pago.origen || '—'}</td>
                  <td className="px-2 py-2">{pago.pagador ?? '—'}</td>
                  <td className="px-2 py-2">{pago.sucursal}</td>
                  <td className="px-2 py-2">{pago.estadoVerificacion}</td>
                  <td className="px-2 py-2">
                    <div>{pago.vinculo.ventaEtiqueta ?? '—'}</div>
                    <div className="text-desvaida">{etiquetaEstado(pago)}</div>
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex flex-wrap gap-1">
                      {puedeConfirmar ? (
                        <Boton
                          tamano="compacto"
                          variante="principal"
                          disabled={enVuelo}
                          aria-busy={enVuelo || undefined}
                          onClick={() =>
                            void correr(pago.id, () => onConfirmar(pago.id))
                          }
                        >
                          {enVuelo ? (
                            <Loader2
                              className="size-4 animate-spin motion-reduce:animate-none"
                              aria-hidden
                            />
                          ) : null}
                          Confirmar
                        </Boton>
                      ) : null}
                      {pago.vinculo.estado === 'propuesto' &&
                      pago.vinculo.ventaPropuestaId !== null ? (
                        <Boton
                          tamano="compacto"
                          variante="peligro"
                          disabled={enVuelo}
                          onClick={() =>
                            void correr(pago.id, () => onRechazar(pago.id))
                          }
                        >
                          Rechazar
                        </Boton>
                      ) : null}
                      <Boton
                        tamano="compacto"
                        variante="secundario"
                        disabled={enVuelo}
                        onClick={() =>
                          setAbierto((actual) =>
                            actual === pago.id ? null : pago.id,
                          )
                        }
                      >
                        Vincular
                      </Boton>
                    </div>
                    <div
                      className="grid transition-[grid-template-rows] duration-media ease-salida motion-reduce:transition-none"
                      inert={abierto === pago.id ? undefined : true}
                      aria-hidden={abierto === pago.id ? undefined : true}
                      style={{
                        gridTemplateRows:
                          abierto === pago.id ? '1fr' : '0fr',
                      }}
                    >
                      <div className="overflow-hidden">
                        <div className="mt-2 flex flex-col items-stretch gap-1 md:flex-row md:flex-nowrap md:items-end">
                          <Selector
                            etiqueta="Venta"
                            ocultarEtiqueta
                            variante="compacto"
                            valor={ventaManual[pago.id] ?? ''}
                            onCambiar={(valor) =>
                              setVentaManual((prev) => ({
                                ...prev,
                                [pago.id]: valor,
                              }))
                            }
                            opciones={[
                              { valor: '', etiqueta: 'Elegir venta' },
                              ...ventas
                                .filter(
                                  (v) =>
                                    v.sucursal === pago.sucursal &&
                                    esMedioDigitalDeVenta(v.medio),
                                )
                                .map((v) => ({
                                  valor: v.id,
                                  etiqueta: `${v.etiqueta} · ${v.medio} · ${formatearImporte(v.totalCentimos)}`,
                                })),
                            ]}
                          />
                          <Boton
                            tamano="compacto"
                            variante="principal"
                            disabled={
                              enVuelo || (ventaManual[pago.id] ?? '') === ''
                            }
                            onClick={() => {
                              const ventaId = ventaManual[pago.id]
                              if (!ventaId) return
                              void correr(pago.id, async () => {
                                await onVincular(pago.id, ventaId)
                                setAbierto(null)
                              })
                            }}
                          >
                            Guardar
                          </Boton>
                        </div>
                      </div>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {cargando ? (
          <p className="p-3 text-sm text-desvaida">Cargando pagos…</p>
        ) : null}
        {!cargando && filtrados.length === 0 ? (
          <p className="p-3 text-sm text-desvaida">
            No hay pagos recibidos para este filtro.
          </p>
        ) : null}
      </div>
    </div>
  )
}
