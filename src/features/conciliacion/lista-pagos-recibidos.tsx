import { Loader2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  etiquetaDeOrigen,
  fechaDdMmAaaa,
  nombreDeSucursal,
} from '../../domain/escaner/etiquetas-cobro.ts'
import { esMedioDigitalDeVenta } from '../../domain/conciliacion/medios.ts'
import {
  centimosDesdeSoles,
  formatearImporte,
} from '../../domain/totales/calculo.ts'
import { Boton, Campo, Etiqueta } from '../../ui/componentes/primitivas.tsx'
import { CampoFecha } from '../../ui/componentes/CampoFecha.tsx'
import { EstadoVacio } from '../../ui/componentes/EstadoVacio.tsx'
import { Selector } from '../../ui/componentes/Selector.tsx'
import type {
  FilaDePagoRecibido,
  VentaVisible,
} from '../../domain/conciliacion/listado.ts'

function etiquetaDeVenta(venta: VentaVisible): string {
  return `${venta.etiqueta} · ${venta.medio} · S/ ${formatearImporte(venta.totalCentimos)}`
}

export type FiltroDeTienda = 'todas' | 'lampa' | 'paruro'

export interface PropsDeListaPagosRecibidos {
  readonly pagos: readonly FilaDePagoRecibido[]
  readonly ventas: readonly VentaVisible[]
  readonly fecha: string
  readonly onCambiarFecha: (fecha: string) => void
  readonly busqueda: string
  readonly onCambiarBusqueda: (valor: string) => void
  readonly cargando?: boolean
  readonly error?: string | null
  readonly onReintentar?: () => void
  readonly mostrarSucursal?: boolean
  readonly filtroTienda?: FiltroDeTienda
  readonly onCambiarFiltroTienda?: (valor: FiltroDeTienda) => void
  readonly onConfirmar: (paymentId: string) => Promise<void>
  readonly onRechazar: (paymentId: string) => Promise<void>
  readonly onVincular: (paymentId: string, ventaId: string) => Promise<void>
}

function montoVisible(soles: number): string {
  return `S/ ${formatearImporte(centimosDesdeSoles(soles))}`
}

function certezaVisible(certeza: string | null): string | null {
  if (certeza === null || certeza.trim() === '') return null
  return `certeza ${certeza}`
}

function verificacionBajoVenta(estado: string): string {
  return `verificación ${estado}`
}

function LineaSecundariaDeTarjeta({
  pago,
  mostrarSucursal,
}: {
  readonly pago: FilaDePagoRecibido
  readonly mostrarSucursal: boolean
}) {
  const datos = datosSecundariosDeTarjeta(pago, mostrarSucursal)
  return (
    <div className="mt-2 flex flex-wrap gap-x-1 gap-y-1 text-sm text-desvaida">
      {datos.map((dato, indice) => (
        <span key={`${pago.id}-${dato}`} className="whitespace-nowrap">
          {indice < datos.length - 1 ? `${dato} · ` : dato}
        </span>
      ))}
    </div>
  )
}

function datosSecundariosDeTarjeta(
  pago: FilaDePagoRecibido,
  mostrarSucursal: boolean,
): readonly string[] {
  const datos = [etiquetaDeOrigen(pago.origen)]
  if (pago.pagador !== null) datos.push(pago.pagador)
  datos.push(verificacionBajoVenta(pago.estadoVerificacion))
  if (mostrarSucursal) datos.push(nombreDeSucursal(pago.sucursal))
  return datos
}

function AccionesDePago({
  pago,
  ventas,
  ocupado,
  abierto,
  ventaElegida,
  onAbrir,
  onElegirVenta,
  onConfirmar,
  onRechazar,
  onVincular,
  onCorrer,
}: {
  readonly pago: FilaDePagoRecibido
  readonly ventas: readonly VentaVisible[]
  readonly ocupado: string | null
  readonly abierto: string | null
  readonly ventaElegida: string
  readonly onAbrir: () => void
  readonly onElegirVenta: (ventaId: string) => void
  readonly onConfirmar: (paymentId: string) => Promise<void>
  readonly onRechazar: (paymentId: string) => Promise<void>
  readonly onVincular: (paymentId: string, ventaId: string) => Promise<void>
  readonly onCorrer: (id: string, trabajo: () => Promise<void>) => Promise<void>
}) {
  const enVuelo = ocupado === pago.id
  const puedeConfirmar =
    pago.vinculo.estado === 'propuesto' &&
    pago.vinculo.ventaPropuestaId !== null
  const ventasDeLaFila = ventas.filter(
    (venta) =>
      venta.sucursal === pago.sucursal && esMedioDigitalDeVenta(venta.medio),
  )

  return (
    <div>
      <div className="flex flex-nowrap items-center justify-end gap-1">
        {puedeConfirmar ? (
          <Boton
            tamano="compacto"
            variante="principal"
            disabled={enVuelo}
            aria-busy={enVuelo || undefined}
            onClick={() => void onCorrer(pago.id, () => onConfirmar(pago.id))}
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
        {puedeConfirmar ? (
          <Boton
            tamano="compacto"
            variante="peligro"
            disabled={enVuelo}
            onClick={() => void onCorrer(pago.id, () => onRechazar(pago.id))}
          >
            Rechazar
          </Boton>
        ) : null}
        <Boton
          tamano="compacto"
          variante="secundario"
          disabled={enVuelo}
          onClick={onAbrir}
        >
          Vincular
        </Boton>
      </div>
      <div
        className="grid transition-[grid-template-rows] duration-media ease-salida motion-reduce:transition-none"
        inert={abierto === pago.id ? undefined : true}
        aria-hidden={abierto === pago.id ? undefined : true}
        style={{
          gridTemplateRows: abierto === pago.id ? '1fr' : '0fr',
        }}
      >
        <div className="overflow-hidden">
          <div className="mt-2 flex flex-col items-stretch gap-2">
            <p className="whitespace-nowrap text-sm font-bold">Elegir venta</p>
            <ul
              className="max-h-40 overflow-y-auto rounded-2xl border border-borde bg-papel"
              role="listbox"
              aria-label="Venta"
            >
              {ventasDeLaFila.length === 0 ? (
                <li className="px-3 py-2 text-sm text-desvaida">
                  No hay ventas digitales de esta sucursal.
                </li>
              ) : (
                ventasDeLaFila.map((venta) => {
                  const elegida = ventaElegida === venta.id
                  return (
                    <li key={venta.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={elegida}
                        className={
                          elegida
                            ? 'flex min-h-10 w-full items-center bg-tinta px-3 py-2 text-left text-sm font-bold text-papel'
                            : 'flex min-h-10 w-full items-center px-3 py-2 text-left text-sm hover:bg-mesa'
                        }
                        onClick={() => onElegirVenta(venta.id)}
                      >
                        {etiquetaDeVenta(venta)}
                      </button>
                    </li>
                  )
                })
              )}
            </ul>
            <Boton
              tamano="compacto"
              variante="principal"
              disabled={enVuelo || ventaElegida === ''}
              onClick={() => {
                if (ventaElegida === '') return
                void onCorrer(pago.id, async () => {
                  await onVincular(pago.id, ventaElegida)
                })
              }}
            >
              Guardar
            </Boton>
          </div>
        </div>
      </div>
    </div>
  )
}

function EstadoDeVinculo({ pago }: { readonly pago: FilaDePagoRecibido }) {
  if (pago.vinculo.estado === 'confirmado') {
    return <span className="whitespace-nowrap">vinculado</span>
  }
  if (pago.vinculo.estado === 'rechazado') {
    return <span className="whitespace-nowrap">rechazado</span>
  }
  if (pago.vinculo.ambiguo || pago.vinculo.certeza === 'ambigua') {
    return <span className="whitespace-nowrap">ambiguo</span>
  }
  if (pago.vinculo.estado === 'propuesto' && pago.vinculo.ventaPropuestaId) {
    const certeza = certezaVisible(pago.vinculo.certeza)
    return (
      <span className="flex flex-col text-desvaida">
        <span className="whitespace-nowrap">propuesto</span>
        {certeza !== null ? (
          <span className="whitespace-nowrap">{certeza}</span>
        ) : null}
      </span>
    )
  }
  return <span className="whitespace-nowrap">sin venta</span>
}

export function ListaPagosRecibidos({
  pagos,
  ventas,
  fecha,
  onCambiarFecha,
  busqueda,
  onCambiarBusqueda,
  cargando = false, // pragma: allowlist secret
  error = null,
  onReintentar,
  mostrarSucursal = false, // pragma: allowlist secret
  filtroTienda,
  onCambiarFiltroTienda,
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
      setAbierto(null)
    } finally {
      setOcupado(null)
    }
  }

  const hayBusqueda = busqueda.trim() !== ''
  const mostrarContador = !cargando && error === null && filtrados.length > 0
  const unidad = filtrados.length === 1 ? 'pago' : 'pagos'

  return (
    <div className="flex flex-col gap-4">
      <search>
        <div className="flex flex-nowrap items-end gap-2">
          <div className="w-[8.75rem] shrink-0">
            <Etiqueta htmlFor="fecha-pagos">Fecha</Etiqueta>
            <CampoFecha
              id="fecha-pagos"
              value={fecha}
              onChange={onCambiarFecha}
            />
          </div>
          {filtroTienda !== undefined && onCambiarFiltroTienda !== undefined ? (
            <div className="w-[6.5rem] shrink-0 md:w-32">
              <Selector
                etiqueta="Tienda"
                ocultarEtiqueta
                variante="compacto"
                className="!min-w-0 !w-full"
                valor={filtroTienda}
                onCambiar={(valor) =>
                  onCambiarFiltroTienda(
                    valor === 'lampa' || valor === 'paruro' ? valor : 'todas',
                  )
                }
                opciones={[
                  { valor: 'todas', etiqueta: 'Todas' },
                  { valor: 'lampa', etiqueta: 'Lampa' },
                  { valor: 'paruro', etiqueta: 'Paruro' },
                ]}
              />
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            <Etiqueta htmlFor="buscar-pagos">Buscar</Etiqueta>
            <Campo
              id="buscar-pagos"
              value={busqueda}
              onChange={(e) => onCambiarBusqueda(e.target.value)}
              placeholder="Buscar"
              variante="en-linea"
              superficie="papel"
              className="rounded-full !border-borde bg-papel"
            />
          </div>
          {mostrarContador ? (
            <p className="mb-2 hidden shrink-0 font-mono text-sm font-bold lg:block">
              {filtrados.length} {unidad}
            </p>
          ) : null}
        </div>
        {mostrarContador ? (
          <p className="mt-2 font-mono text-sm font-bold lg:hidden">
            {filtrados.length} {unidad}
          </p>
        ) : null}
      </search>

      {error !== null ? (
        <div
          className="rounded-2xl border border-borde bg-papel p-4"
          role="alert"
        >
          <p className="text-sm text-tinta">{error}</p>
          {onReintentar !== undefined ? (
            <Boton className="mt-3" variante="principal" onClick={onReintentar}>
              Reintentar
            </Boton>
          ) : null}
        </div>
      ) : null}

      {error === null && cargando ? (
        <div
          className="rounded-2xl border border-borde bg-papel p-4"
          aria-busy="true"
          aria-live="polite"
        >
          <p className="mb-3 text-sm font-bold text-tinta">Cargando pagos…</p>
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map((fila) => (
              <div
                key={fila}
                className="h-11 animate-pulse rounded-xl border border-borde bg-[#F3F4F6] motion-reduce:animate-none"
              />
            ))}
          </div>
        </div>
      ) : null}

      {error === null && !cargando && pagos.length === 0 ? (
        <div className="rounded-2xl border border-borde bg-papel">
          <EstadoVacio
            titulo={`No hay pagos recibidos el ${fechaDdMmAaaa(fecha)}`}
          >
            <p>Cambia la fecha para ver otro día.</p>
            <Boton
              className="mt-3"
              variante="secundario"
              onClick={() => document.getElementById('fecha-pagos')?.focus()}
            >
              Cambiar fecha
            </Boton>
          </EstadoVacio>
        </div>
      ) : null}

      {error === null &&
      !cargando &&
      pagos.length > 0 &&
      filtrados.length === 0 &&
      hayBusqueda ? (
        <div className="rounded-2xl border border-borde bg-papel">
          <EstadoVacio titulo="Ningún pago coincide con la búsqueda">
            <Boton
              className="mt-3"
              variante="secundario"
              onClick={() => onCambiarBusqueda('')}
            >
              Limpiar búsqueda
            </Boton>
          </EstadoVacio>
        </div>
      ) : null}

      {error === null && !cargando && filtrados.length > 0 ? (
        <>
          <ul
            className="flex flex-col gap-3 lg:hidden"
            aria-label="Pagos recibidos"
          >
            {filtrados.map((pago) => (
              <li
                key={pago.id}
                data-pago={pago.codigo}
                className="rounded-2xl border border-borde bg-papel p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-sm">
                      {pago.hora || '—'} · {pago.medio || '—'}
                    </p>
                    <p className="font-mono text-sm">{pago.codigo || '—'}</p>
                  </div>
                  <p className="shrink-0 text-right font-bold tabular-nums">
                    {montoVisible(pago.montoSoles)}
                  </p>
                </div>
                <LineaSecundariaDeTarjeta
                  pago={pago}
                  mostrarSucursal={mostrarSucursal}
                />
                <div className="mt-2">
                  {pago.vinculo.ventaEtiqueta !== null ? (
                    <div>{pago.vinculo.ventaEtiqueta}</div>
                  ) : null}
                  <EstadoDeVinculo pago={pago} />
                </div>
                <div className="mt-3">
                  <AccionesDePago
                    pago={pago}
                    ventas={ventas}
                    ocupado={ocupado}
                    abierto={abierto}
                    ventaElegida={ventaManual[pago.id] ?? ''}
                    onAbrir={() =>
                      setAbierto((actual) =>
                        actual === pago.id ? null : pago.id,
                      )
                    }
                    onElegirVenta={(ventaId) =>
                      setVentaManual((prev) => ({
                        ...prev,
                        [pago.id]: ventaId,
                      }))
                    }
                    onConfirmar={onConfirmar}
                    onRechazar={onRechazar}
                    onVincular={onVincular}
                    onCorrer={correr}
                  />
                </div>
              </li>
            ))}
          </ul>

          <div
            className="hidden overflow-x-auto rounded-2xl border border-borde bg-papel lg:block"
            role="region"
            aria-label="Pagos recibidos"
          >
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-borde text-desvaida">
                  <th className="px-1 py-2">Hora</th>
                  <th className="px-1 py-2">Medio</th>
                  <th className="px-1 py-2 text-right">Monto</th>
                  <th className="px-1 py-2">Código</th>
                  <th className="px-1 py-2">Origen</th>
                  <th className="px-1 py-2">Pagador</th>
                  {mostrarSucursal ? (
                    <th className="px-1 py-2">Sucursal</th>
                  ) : null}
                  <th
                    className={
                      mostrarSucursal
                        ? 'hidden px-1 py-2 min-[1600px]:table-cell'
                        : 'hidden px-1 py-2 min-[1366px]:table-cell'
                    }
                  >
                    Verificación
                  </th>
                  <th className="px-1 py-2">Venta</th>
                  <th className="w-[17.5rem] whitespace-nowrap px-2 py-2">
                    Revisión
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((pago) => (
                  <tr
                    key={pago.id}
                    data-pago={pago.codigo}
                    className="border-b border-borde align-top last:border-0"
                  >
                    <td className="whitespace-nowrap px-1 py-2 font-mono">
                      {pago.hora || '—'}
                    </td>
                    <td className="px-1 py-2">{pago.medio || '—'}</td>
                    <td className="whitespace-nowrap px-1 py-2 text-right font-bold tabular-nums">
                      {montoVisible(pago.montoSoles)}
                    </td>
                    <td className="px-1 py-2 font-mono">
                      {pago.codigo || '—'}
                    </td>
                    <td className="whitespace-nowrap px-1 py-2">
                      {etiquetaDeOrigen(pago.origen)}
                    </td>
                    <td className="whitespace-nowrap px-1 py-2">
                      {pago.pagador ?? '—'}
                    </td>
                    {mostrarSucursal ? (
                      <td className="px-1 py-2">
                        {nombreDeSucursal(pago.sucursal)}
                      </td>
                    ) : null}
                    <td
                      className={
                        mostrarSucursal
                          ? 'hidden px-1 py-2 min-[1600px]:table-cell'
                          : 'hidden px-1 py-2 min-[1366px]:table-cell'
                      }
                    >
                      {pago.estadoVerificacion}
                    </td>
                    <td className="px-1 py-2">
                      {pago.vinculo.ventaEtiqueta !== null ? (
                        <div className="whitespace-nowrap">
                          {pago.vinculo.ventaEtiqueta}
                        </div>
                      ) : null}
                      <EstadoDeVinculo pago={pago} />
                      <div
                        className={
                          mostrarSucursal
                            ? 'text-desvaida min-[1600px]:hidden'
                            : 'text-desvaida min-[1366px]:hidden'
                        }
                      >
                        {verificacionBajoVenta(pago.estadoVerificacion)}
                      </div>
                    </td>
                    <td className="w-[17.5rem] whitespace-nowrap px-2 py-2">
                      <AccionesDePago
                        pago={pago}
                        ventas={ventas}
                        ocupado={ocupado}
                        abierto={abierto}
                        ventaElegida={ventaManual[pago.id] ?? ''}
                        onAbrir={() =>
                          setAbierto((actual) =>
                            actual === pago.id ? null : pago.id,
                          )
                        }
                        onElegirVenta={(ventaId) =>
                          setVentaManual((prev) => ({
                            ...prev,
                            [pago.id]: ventaId,
                          }))
                        }
                        onConfirmar={onConfirmar}
                        onRechazar={onRechazar}
                        onVincular={onVincular}
                        onCorrer={correr}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  )
}
