import {
  AlertTriangle,
  Check,
  Loader2,
  RefreshCw,
  ScanText,
  Sparkles,
  X,
} from 'lucide-react'

export type EstadoDeProceso =
  | 'uploading'
  | 'processing_ocr'
  | 'processing_ai'
  | 'error'

export interface EscaneoPendiente {
  readonly id: string
  readonly previewUrl: string
  readonly modo: 'ocr' | 'ia'
  readonly estado: EstadoDeProceso
  readonly fotoGuardada: boolean
  readonly error?: string
  readonly filePath?: string
  readonly blob?: Blob
}

const TEXTOS: Record<
  EstadoDeProceso,
  { title: string; subtitle: string; error: boolean }
> = {
  uploading: {
    title: 'Subiendo imagen…',
    subtitle: 'Enviando el comprobante',
    error: false, // pragma: allowlist secret
  },
  processing_ocr: {
    title: 'Procesando con OCR…',
    subtitle: 'Leyendo el comprobante',
    error: false, // pragma: allowlist secret
  },
  processing_ai: {
    title: 'Procesando con IA…',
    subtitle: 'Analizando el comprobante',
    error: false, // pragma: allowlist secret
  },
  error: {
    title: 'Pago no reconocido',
    subtitle: 'Error de reconocimiento',
    error: true, // pragma: allowlist secret
  },
}

export function TarjetaProceso({
  pendiente,
  onCerrar,
  onReintentar,
  onVerFoto,
}: {
  readonly pendiente: EscaneoPendiente
  readonly onCerrar: () => void
  readonly onReintentar: () => void
  readonly onVerFoto: () => void
}) {
  const copy = TEXTOS[pendiente.estado]
  const enCurso = pendiente.estado !== 'error'
  const Icono = pendiente.modo === 'ia' ? Sparkles : ScanText

  return (
    <article
      className={`rounded-2xl border bg-papel p-4 shadow-sm ${
        copy.error ? 'border-aviso/40' : 'border-borde'
      }`}
      aria-live="polite"
      aria-busy={enCurso}
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icono className="size-5 shrink-0 text-tinta" />
          <span className="text-etiqueta font-semibold uppercase tracking-wide text-desvaida">
            {pendiente.modo === 'ia' ? 'IA' : 'OCR'}
          </span>
        </div>
        {pendiente.estado === 'error' ? (
          <div className="flex items-center">
            <button
              type="button"
              onClick={onReintentar}
              className="rounded-lg p-1.5 text-tinta hover:bg-mesa"
              title="Reintentar"
              aria-label="Reintentar análisis"
            >
              <RefreshCw className="size-4" />
            </button>
            <button
              type="button"
              onClick={onCerrar}
              className="rounded-lg p-1.5 text-aviso hover:bg-mesa"
              title="Cerrar"
              aria-label="Cerrar error"
            >
              <X className="size-4" />
            </button>
          </div>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onVerFoto}
          className="shrink-0 rounded"
          aria-label="Ver foto del comprobante"
        >
          <img
            src={pendiente.previewUrl}
            alt="Foto del pago"
            className={`h-14 w-11 rounded object-cover ${
              copy.error ? 'ring-2 ring-aviso' : ''
            }`}
          />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {enCurso ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-tinta" />
            ) : (
              <AlertTriangle className="size-4 shrink-0 text-aviso" />
            )}
            <p className="truncate text-base font-semibold text-tinta">
              {copy.title}
            </p>
          </div>
          <p className="mt-0.5 text-sm text-desvaida">
            {pendiente.estado === 'error' && pendiente.error
              ? pendiente.error
              : copy.subtitle}
          </p>
          {pendiente.fotoGuardada ? (
            <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-sello">
              <Check className="size-3.5" aria-hidden />
              Foto guardada
            </p>
          ) : null}
          {enCurso ? (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-mesa">
              <div className="h-full w-1/3 animate-pulse rounded-full bg-tinta/30" />
            </div>
          ) : null}
        </div>
      </div>
    </article>
  )
}
