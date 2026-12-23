import { Camera, Loader2 } from 'lucide-react'
import type { MedioDeVenta } from '../../domain/conciliacion/medios.ts'
import { formatearImporte } from '../../domain/totales/calculo.ts'
import type { Centimos } from '../../domain/totales/calculo.ts'
import { Boton } from './primitivas.tsx'
import { Selector } from './Selector.tsx'

/**
 * Pie del total. Anclado abajo, Soft-Pill, a todo el ancho del área de trabajo.
 * En modo cotización el CTA principal es Guardar (no Emitir).
 */

export type EstadoDeEmision = 'listo' | 'emitiendo' | 'emitido' | 'inhabilitado'

export interface PropsDePieTotal {
  readonly total: Centimos
  readonly medioPago: MedioDeVenta
  readonly onCambiarMedioPago: (medio: MedioDeVenta) => void
  readonly estado: EstadoDeEmision
  readonly motivoDeBloqueo: string | null
  readonly onEmitir: () => void
  /** Si true, el botón principal guarda cotización en lugar de emitir. */
  readonly modoCotizacion?: boolean
  readonly onGuardarCotizacion?: () => void
  readonly guardandoCotizacion?: boolean
  readonly puedeGuardarCotizacion?: boolean
  readonly proveedorCaido?: boolean
  readonly sinRed?: boolean
  readonly onCapturarLista: () => void
  readonly capturandoLista?: boolean
  readonly puedeCapturarLista?: boolean
}

const OPCIONES_PAGO = [
  { valor: 'efectivo', etiqueta: 'efectivo' },
  { valor: 'yape', etiqueta: 'yape' },
  { valor: 'plin', etiqueta: 'plin' },
  { valor: 'transferencia', etiqueta: 'transferencia' },
  { valor: 'tarjeta', etiqueta: 'tarjeta' },
] as const

export function PieTotal({
  total,
  medioPago,
  onCambiarMedioPago,
  estado,
  motivoDeBloqueo,
  onEmitir,
  modoCotizacion = false, // pragma: allowlist secret
  onGuardarCotizacion,
  guardandoCotizacion = false, // pragma: allowlist secret
  puedeGuardarCotizacion = false, // pragma: allowlist secret
  proveedorCaido = false, // pragma: allowlist secret
  sinRed = false, // pragma: allowlist secret
  onCapturarLista,
  capturandoLista = false, // pragma: allowlist secret
  puedeCapturarLista = false, // pragma: allowlist secret
}: PropsDePieTotal) {
  const bloqueado = estado === 'inhabilitado' || motivoDeBloqueo !== null
  const enVuelo = estado === 'emitiendo'
  const puedeGuardar =
    modoCotizacion &&
    onGuardarCotizacion !== undefined &&
    puedeGuardarCotizacion &&
    !guardandoCotizacion &&
    !sinRed &&
    !enVuelo

  return (
    <div className="sticky bottom-0 z-20 w-full border-t border-borde bg-papel shadow-md">
      {motivoDeBloqueo !== null && (
        <p
          role="status"
          id="motivo-de-bloqueo"
          className="w-full border-b border-aviso px-4 py-1.5 text-cuerpo font-bold text-aviso"
        >
          {motivoDeBloqueo}
        </p>
      )}

      {proveedorCaido && motivoDeBloqueo === null && !modoCotizacion && (
        <p
          role="status"
          className="w-full border-b border-aviso px-4 py-1.5 text-cuerpo text-aviso"
        >
          El servicio de emisión no responde. Puedes armar el pedido; al emitir,
          si sigue caído, te pedirá reintentar más tarde.
        </p>
      )}

      <div
        className={[
          // Una sola fila en móvil: pago+cámara | total | CTA (sin wrap disperso).
          'grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 px-3 py-2',
          'md:flex md:flex-wrap md:gap-4 md:px-4 md:py-3',
        ].join(' ')}
      >
        <div className="flex min-h-11 min-w-0 items-center gap-2">
          {!modoCotizacion ? (
            <div className="min-w-0 flex-1">
              <Selector
                etiqueta="Pago"
                ocultarEtiqueta
                valor={medioPago}
                onCambiar={onCambiarMedioPago}
                opciones={OPCIONES_PAGO}
                variante="compacto"
              />
            </div>
          ) : null}
          <Boton
            tamano="icono"
            variante="secundario"
            aria-label="Capturar lista de productos"
            aria-busy={capturandoLista || undefined}
            disabled={!puedeCapturarLista || capturandoLista}
            onClick={onCapturarLista}
          >
            {capturandoLista ? (
              <Loader2
                className="size-5 animate-spin motion-reduce:animate-none"
                aria-hidden
              />
            ) : (
              <Camera className="size-5" aria-hidden />
            )}
          </Boton>
        </div>

        <div className="flex min-h-11 shrink-0 items-center gap-1.5 md:ml-auto md:gap-3">
          <span className="hidden font-mono text-etiqueta uppercase text-desvaida md:inline">
            Total
          </span>
          <output
            aria-label="Total del pedido"
            className="font-mono tabular-nums text-entrada font-bold leading-none text-tinta md:text-total"
          >
            {formatearImporte(total)}
          </output>
        </div>

        {modoCotizacion ? (
          <Boton
            variante="principal"
            tamano="grande"
            className="shrink-0 uppercase"
            onClick={onGuardarCotizacion}
            disabled={!puedeGuardar}
            aria-busy={guardandoCotizacion || undefined}
          >
            {guardandoCotizacion ? 'Guardando…' : 'Guardar'}
          </Boton>
        ) : (
          <Boton
            variante="principal"
            tamano="grande"
            className="shrink-0 uppercase"
            onClick={onEmitir}
            disabled={bloqueado || enVuelo || estado === 'emitido'}
            aria-busy={enVuelo || undefined}
            aria-describedby={
              motivoDeBloqueo !== null ? 'motivo-de-bloqueo' : undefined
            }
          >
            {enVuelo
              ? 'Emitiendo…'
              : estado === 'emitido'
                ? 'Emitido'
                : 'Emitir'}
          </Boton>
        )}
      </div>
    </div>
  )
}
