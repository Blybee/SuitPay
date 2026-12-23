import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, Loader2, Mic, Plus, Trash2, X } from 'lucide-react'
import {
  aplicarDictadoDeCierre,
  mensajeDeErrorDeCierre,
  textoDeVentas,
  totalesDeCierre,
  ventasAlAbrirCierre,
} from '../../domain/escaner/cierre-caja.ts'
import {
  analizarAudioDeCierreFn,
  guardarCierreDelDiaFn,
  leerCierreDelDiaFn,
} from './escaner.funciones.ts'
import { formatoDuracion, useGrabadoraDeCierre } from './grabadora.ts'

interface FilaGasto {
  id: string
  descripcion: string
  monto: string
}

interface FilaPendiente {
  id: string
  cliente: string
  deuda: string
}

const GASTOS_INICIALES: { descripcion: string; monto?: number }[] = [
  { descripcion: 'agua', monto: 5 },
  { descripcion: 'pandero', monto: 100 },
  { descripcion: 'Bolsas' },
  { descripcion: 'Mercaderia' },
]

function parseAmount(value: string): number {
  const n = parseFloat(value.replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

function formatAmountInput(value: number): string {
  if (!value) return ''
  return String(value)
}

export function formatVentasDelSistema(value: number): string {
  return textoDeVentas(value)
}

function gastosPorOmision(): FilaGasto[] {
  return GASTOS_INICIALES.map((g, i) => ({
    id: `default-gasto-${i}`,
    descripcion: g.descripcion,
    monto: formatAmountInput(g.monto ?? 0),
  }))
}

function Seccion({
  step,
  title,
  subtitle,
  action,
  children,
}: {
  readonly step: number
  readonly title: string
  readonly subtitle?: string
  readonly action?: ReactNode
  readonly children: ReactNode
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-borde bg-papel">
      <div className="flex items-start justify-between gap-3 border-b border-borde bg-mesa px-4 py-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-tinta text-xs font-bold text-papel">
            {step}
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-bold leading-tight text-tinta">
              {title}
            </h3>
            {subtitle ? (
              <p className="mt-0.5 text-xs text-desvaida">{subtitle}</p>
            ) : null}
          </div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className="space-y-3 p-4">{children}</div>
    </section>
  )
}

function CampoMonto({
  label,
  hint,
  value,
  onChange,
}: {
  readonly label: string
  readonly hint?: string
  readonly value: string
  readonly onChange: (value: string) => void
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-desvaida">
        {label}
      </span>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-semibold text-desvaida">
          S/
        </span>
        <input
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-lg border border-borde bg-papel py-2.5 pl-10 pr-3 text-right font-mono text-lg font-semibold tabular-nums text-tinta"
          placeholder="0.00"
        />
      </div>
      {hint ? <p className="mt-1 text-xs text-desvaida">{hint}</p> : null}
    </label>
  )
}

function TotalCalculado({
  label,
  formula,
  value,
  fuerte,
}: {
  readonly label: string
  readonly formula?: string
  readonly value: number
  readonly fuerte?: boolean
}) {
  return (
    <div
      className={`rounded-lg border px-3 py-3 ${
        fuerte ? 'border-tinta bg-tinta' : 'border-borde bg-mesa'
      }`}
    >
      <div className="flex items-end justify-between gap-3">
        <div>
          <p
            className={`text-xs font-semibold uppercase tracking-wide ${
              fuerte ? 'text-papel/80' : 'text-desvaida'
            }`}
          >
            {label}
          </p>
          {formula ? (
            <p
              className={`mt-0.5 text-[11px] ${fuerte ? 'text-papel/70' : 'text-desvaida'}`}
            >
              {formula}
            </p>
          ) : null}
        </div>
        <p
          className={`font-mono text-xl font-bold tabular-nums leading-none ${
            fuerte ? 'text-papel' : 'text-tinta'
          }`}
        >
          S/ {value.toFixed(2)}
        </p>
      </div>
    </div>
  )
}

export function FormularioCierre({
  sucursal,
  dateKey,
  transferencias,
}: {
  readonly sucursal: 'lampa' | 'paruro' | null
  readonly dateKey: string
  readonly transferencias: number
}) {
  const grabadora = useGrabadoraDeCierre()
  const [cargando, setCargando] = useState(true) // pragma: allowlist secret
  const [guardando, setGuardando] = useState(false) // pragma: allowlist secret
  const [error, setError] = useState<string | null>(null)
  const [ventas, setVentas] = useState('')
  const [caja, setCaja] = useState('')
  const [efectivoDia, setEfectivoDia] = useState('')
  const [gastos, setGastos] = useState<FilaGasto[]>(() => gastosPorOmision())
  const [pagosPendientes, setPagosPendientes] = useState<FilaPendiente[]>([])
  const [nuevoCliente, setNuevoCliente] = useState('')
  const [nuevaDeuda, setNuevaDeuda] = useState('')
  const [erroresPendiente, setErroresPendiente] = useState<{
    cliente?: string
    deuda?: string
  }>({})
  const [faseAudio, setFaseAudio] = useState<
    'idle' | 'recording' | 'processing'
  >('idle')
  const [errorAudio, setErrorAudio] = useState<string | null>(null)
  const [guardado, setGuardado] = useState(false) // pragma: allowlist secret

  useEffect(() => {
    if (!sucursal) {
      setCargando(false) // pragma: allowlist secret
      return
    }
    let cancelado = false // pragma: allowlist secret
    setCargando(true) // pragma: allowlist secret
    void leerCierreDelDiaFn({ data: { dateKey } }).then((respuesta) => {
      if (cancelado) return
      const resultado =
        respuesta.ok &&
        respuesta.resultado &&
        typeof respuesta.resultado === 'object'
          ? (respuesta.resultado as {
              dia?: unknown
              ventasDelSistema?: unknown
            })
          : null
      const dia = resultado && 'dia' in resultado ? resultado.dia : null
      const ventasDelSistema = Number(resultado?.ventasDelSistema)
      if (dia && typeof dia === 'object') {
        const d = dia as {
          ventas?: number
          caja?: number
          efectivoDia?: number
          gastos?: { descripcion: string; monto: number }[]
          pagosPendientes?: { cliente: string; deuda: number }[]
        }
        setVentas(
          formatVentasDelSistema(
            ventasAlAbrirCierre({
              guardado: Number(d.ventas) || 0,
              sistema: Number.isFinite(ventasDelSistema) ? ventasDelSistema : 0,
            }),
          ),
        )
        setCaja(formatAmountInput(Number(d.caja) || 0))
        setEfectivoDia(formatAmountInput(Number(d.efectivoDia) || 0))
        setGastos(
          Array.isArray(d.gastos) && d.gastos.length > 0
            ? d.gastos.map((g, i) => ({
                id: `gasto-${i}`,
                descripcion: g.descripcion,
                monto: formatAmountInput(g.monto),
              }))
            : gastosPorOmision(),
        )
        setPagosPendientes(
          Array.isArray(d.pagosPendientes)
            ? d.pagosPendientes.map((p, i) => ({
                id: `pp-${i}`,
                cliente: p.cliente,
                deuda: formatAmountInput(p.deuda),
              }))
            : [],
        )
      } else {
        setVentas(
          formatVentasDelSistema(
            ventasAlAbrirCierre({
              guardado: null,
              sistema: Number.isFinite(ventasDelSistema) ? ventasDelSistema : 0,
            }),
          ),
        )
        setCaja('')
        setEfectivoDia('')
        setGastos(gastosPorOmision())
        setPagosPendientes([])
      }
      setCargando(false) // pragma: allowlist secret
    })
    return () => {
      cancelado = true // pragma: allowlist secret
    }
  }, [sucursal, dateKey])

  const dayInput = {
    ventas: parseAmount(ventas),
    caja: parseAmount(caja),
    efectivoDia: parseAmount(efectivoDia),
    gastos: gastos
      .filter((g) => g.descripcion.trim() || g.monto.trim())
      .map((g) => ({
        descripcion: g.descripcion.trim(),
        monto: parseAmount(g.monto),
      })),
    pagosPendientes: pagosPendientes
      .filter((p) => p.cliente.trim() && parseAmount(p.deuda) > 0)
      .map((p) => ({
        cliente: p.cliente.trim(),
        deuda: parseAmount(p.deuda),
      })),
  }
  const totales = totalesDeCierre(dayInput, transferencias)

  async function dictar(): Promise<void> {
    setErrorAudio(null)
    setGuardado(false) // pragma: allowlist secret
    if (faseAudio === 'idle') {
      await grabadora.startRecording()
      setFaseAudio('recording')
      return
    }
    if (faseAudio === 'recording') {
      setFaseAudio('processing')
      try {
        const blob = await grabadora.stopRecording()
        if (!blob) throw new Error('No se obtuvo audio')
        const audioBase64 = await blobABase64(blob)
        const respuesta = await analizarAudioDeCierreFn({
          data: {
            audioBase64,
            mimeType: blob.type || 'audio/webm',
            durationSec: grabadora.durationSec,
          },
        })
        if (!respuesta.ok) {
          throw new Error(
            respuesta.error?.mensaje ?? 'No se pudo analizar el audio.',
          )
        }
        const result = respuesta.resultado as {
          ventas?: number
          caja?: number
          efectivoDia?: number
          gastos?: { descripcion: string; monto: number }[]
        }
        const dictado = aplicarDictadoDeCierre(
          { ventas: parseAmount(ventas) },
          {
            ventas: Number(result.ventas) || 0,
            caja: Number(result.caja) || 0,
            efectivoDia: Number(result.efectivoDia) || 0,
            gastos: Array.isArray(result.gastos) ? result.gastos : [],
          },
        )
        setCaja(formatAmountInput(dictado.caja))
        setEfectivoDia(formatAmountInput(dictado.efectivoDia))
        setGastos(
          dictado.gastos.length > 0
            ? dictado.gastos.map((g, i) => ({
                id: `audio-${i}`,
                descripcion: g.descripcion.trim(),
                monto: formatAmountInput(Number(g.monto) || 0),
              }))
            : gastosPorOmision(),
        )
      } catch (err) {
        setErrorAudio(
          err instanceof Error ? err.message : 'Error al procesar audio',
        )
        grabadora.cancelRecording()
      } finally {
        setFaseAudio('idle')
      }
    }
  }

  async function guardar(): Promise<void> {
    setGuardando(true) // pragma: allowlist secret
    setError(null)
    setGuardado(false) // pragma: allowlist secret
    const respuesta = await guardarCierreDelDiaFn({
      data: { dateKey, ...dayInput },
    })
    setGuardando(false) // pragma: allowlist secret
    if (!respuesta.ok) {
      setError(
        mensajeDeErrorDeCierre(
          respuesta.error?.mensaje ?? 'No se pudo guardar el cierre.',
        ),
      )
      return
    }
    setGuardado(true) // pragma: allowlist secret
  }

  if (cargando) {
    return (
      <div className="rounded-2xl bg-papel p-8 text-center text-desvaida shadow-sm">
        Cargando cierre…
      </div>
    )
  }
  if (!sucursal) {
    return (
      <div className="rounded-2xl bg-papel p-8 text-center text-desvaida shadow-sm">
        No hay sucursal asignada a tu perfil.
      </div>
    )
  }

  const grabando = faseAudio === 'recording'
  const procesando = faseAudio === 'processing'
  const resultadoTono =
    totales.resultado > 0
      ? { box: 'border-sello bg-mesa', texto: 'text-sello', badge: 'Superávit' }
      : totales.resultado < 0
        ? { box: 'border-aviso bg-mesa', texto: 'text-aviso', badge: 'Déficit' }
        : {
            box: 'border-borde bg-mesa',
            texto: 'text-tinta',
            badge: 'Cuadrado',
          }

  return (
    <div className="space-y-4">
      <div className="flex min-h-14 w-full items-center gap-2">
        {grabando ? (
          <button
            type="button"
            onClick={() => {
              grabadora.cancelRecording()
              setFaseAudio('idle')
              setErrorAudio(null)
            }}
            aria-label="Cancelar"
            className="flex size-14 items-center justify-center rounded-full bg-tinta text-papel"
          >
            <X className="size-6" />
          </button>
        ) : null}
        <div
          className={`flex h-14 min-w-0 flex-1 overflow-hidden shadow-md ${
            grabando ? 'rounded-2xl bg-mesa' : 'rounded-full bg-tinta'
          }`}
        >
          {grabando ? (
            <p className="flex h-full w-full items-center px-4 text-sm text-tinta">
              Grabando cierre de caja… ({formatoDuracion(grabadora.durationSec)}
              )
            </p>
          ) : (
            <button
              type="button"
              onClick={() => void dictar()}
              disabled={procesando}
              className="flex h-full w-full items-center justify-center gap-2 font-semibold text-papel disabled:opacity-60"
            >
              {procesando ? (
                <>
                  <Loader2 className="size-5 animate-spin" />
                  Procesando audio…
                </>
              ) : (
                <>
                  <Mic className="size-5" />
                  Dictar
                </>
              )}
            </button>
          )}
        </div>
        {grabando ? (
          <button
            type="button"
            onClick={() => void dictar()}
            aria-label="Confirmar y procesar"
            className="flex size-14 items-center justify-center rounded-full bg-tinta text-papel"
          >
            <Check className="size-6" />
          </button>
        ) : null}
      </div>
      {errorAudio || grabadora.error ? (
        <p
          role="alert"
          className="rounded-xl border border-aviso/30 bg-papel px-4 py-3 text-sm text-aviso"
        >
          {errorAudio || grabadora.error}
        </p>
      ) : null}

      <Seccion
        step={1}
        title="Ingresos"
        subtitle="Ventas del sistema + efectivo en caja"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <CampoMonto
            label="Ventas"
            hint="Total de comprobantes de venta del día. Puedes corregirlo."
            value={ventas}
            onChange={setVentas}
          />
          <CampoMonto
            label="Caja"
            hint="Efectivo de inicio"
            value={caja}
            onChange={setCaja}
          />
        </div>
        <TotalCalculado
          label="Total 1"
          formula="Ventas + Caja"
          value={totales.total1}
        />
      </Seccion>

      <Seccion
        step={2}
        title="Gastos"
        subtitle="Se restan del total 1"
        action={
          <button
            type="button"
            onClick={() =>
              setGastos((prev) => [
                ...prev,
                { id: `g-${Date.now()}`, descripcion: '', monto: '' },
              ])
            }
            className="inline-flex items-center gap-1 rounded-lg border border-tinta bg-papel px-2.5 py-1.5 text-xs font-semibold text-tinta"
          >
            <Plus className="size-3.5" />
            Agregar
          </button>
        }
      >
        <div className="overflow-hidden rounded-lg border border-borde">
          {gastos.map((gasto, idx) => (
            <div
              key={gasto.id}
              className="grid grid-cols-[1fr_6.5rem_2.25rem] items-center gap-2 border-b border-borde px-3 py-2 last:border-0"
            >
              <input
                type="text"
                value={gasto.descripcion}
                onChange={(e) =>
                  setGastos((prev) =>
                    prev.map((g, i) =>
                      i === idx ? { ...g, descripcion: e.target.value } : g,
                    ),
                  )
                }
                className="w-full rounded-md border border-borde px-2.5 py-2 text-sm"
                placeholder="Ej. transporte"
              />
              <input
                type="text"
                inputMode="decimal"
                value={gasto.monto}
                onChange={(e) =>
                  setGastos((prev) =>
                    prev.map((g, i) =>
                      i === idx ? { ...g, monto: e.target.value } : g,
                    ),
                  )
                }
                className="w-full rounded-md border border-borde px-2 py-2 text-right font-mono text-sm"
                placeholder="0.00"
              />
              <button
                type="button"
                onClick={() =>
                  setGastos((prev) => prev.filter((_, i) => i !== idx))
                }
                className="mx-auto p-1.5 text-desvaida hover:text-aviso"
                aria-label="Eliminar gasto"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
        <TotalCalculado
          label="Total 2"
          formula="Total 1 − gastos"
          value={totales.total2}
        />
      </Seccion>

      <Seccion
        step={3}
        title="Salidas del día"
        subtitle="Transferencias + efectivo + pagos pendientes"
      >
        <TotalCalculado
          label="Transferencias"
          formula="Total de pagos del día"
          value={transferencias}
        />
        <CampoMonto
          label="Efectivo de ventas"
          value={efectivoDia}
          onChange={setEfectivoDia}
        />
        <div className="space-y-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_7rem_auto]">
            <input
              type="text"
              value={nuevoCliente}
              onChange={(e) => setNuevoCliente(e.target.value)}
              className="rounded-md border border-borde px-2.5 py-2 text-sm"
              placeholder="Nombre del cliente"
            />
            <input
              type="text"
              inputMode="decimal"
              value={nuevaDeuda}
              onChange={(e) => setNuevaDeuda(e.target.value)}
              className="rounded-md border border-borde px-2 py-2 text-right font-mono text-sm"
              placeholder="0.00"
            />
            <button
              type="button"
              onClick={() => {
                const cliente = nuevoCliente.trim()
                const deudaMonto = parseAmount(nuevaDeuda)
                const next: { cliente?: string; deuda?: string } = {}
                if (!cliente) next.cliente = 'El cliente es obligatorio'
                if (!(deudaMonto > 0))
                  next.deuda = 'La deuda debe ser mayor a cero'
                if (next.cliente || next.deuda) {
                  setErroresPendiente(next)
                  return
                }
                setPagosPendientes((prev) => [
                  ...prev,
                  {
                    id: `pp-${Date.now()}`,
                    cliente,
                    deuda: nuevaDeuda.trim(),
                  },
                ])
                setNuevoCliente('')
                setNuevaDeuda('')
                setErroresPendiente({})
              }}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-tinta px-3 text-xs font-semibold text-tinta"
            >
              <Plus className="size-3.5" />
              Agregar
            </button>
          </div>
          {erroresPendiente.cliente ? (
            <p className="text-xs text-aviso">{erroresPendiente.cliente}</p>
          ) : null}
          {erroresPendiente.deuda ? (
            <p className="text-xs text-aviso">{erroresPendiente.deuda}</p>
          ) : null}
          {pagosPendientes.map((pago) => (
            <div key={pago.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm">
                {pago.cliente}
              </span>
              <span className="font-mono text-sm font-semibold">
                S/ {parseAmount(pago.deuda).toFixed(2)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setPagosPendientes((prev) =>
                    prev.filter((p) => p.id !== pago.id),
                  )
                }
                aria-label={`Eliminar pago pendiente de ${pago.cliente}`}
              >
                <Trash2 className="size-4 text-desvaida" />
              </button>
            </div>
          ))}
        </div>
        <TotalCalculado
          label="Total 3"
          formula="Transferencias + efectivo + pendientes"
          value={totales.total3}
        />
      </Seccion>

      <div className={`rounded-2xl border-2 px-4 py-4 ${resultadoTono.box}`}>
        <div className="mb-2 flex items-start justify-between gap-3">
          <div>
            <p
              className={`text-xs font-semibold uppercase tracking-wide ${resultadoTono.texto}`}
            >
              Resultado final
            </p>
            <p className="mt-0.5 text-[11px] text-desvaida">
              Total 3 − total 2
            </p>
          </div>
          <span className="rounded-full bg-tinta px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-papel">
            {resultadoTono.badge}
          </span>
        </div>
        <p
          className={`text-right font-mono text-3xl font-bold tabular-nums ${resultadoTono.texto}`}
        >
          S/ {totales.resultado.toFixed(2)}
        </p>
      </div>

      {error ? <p className="text-sm text-aviso">{error}</p> : null}
      {guardado ? (
        <p className="flex items-center gap-1.5 text-sm font-medium text-sello">
          <Check className="size-4" />
          Cierre guardado
        </p>
      ) : null}

      <button
        type="button"
        onClick={() => void guardar()}
        disabled={guardando}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-tinta py-3.5 font-semibold text-papel disabled:opacity-50"
      >
        {guardando ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Guardando…
          </>
        ) : (
          'Guardar cierre'
        )}
      </button>
    </div>
  )
}

async function blobABase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary)
}
