import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

export function VisorDeComprobante({
  url,
  onCerrar,
}: {
  readonly url: string
  readonly onCerrar: () => void
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCerrar()
    }
    window.addEventListener('keydown', onKey)
    const previo = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previo
    }
  }, [onCerrar])

  const overlay = (
    <div
      role="dialog"
      aria-modal="true" // pragma: allowlist secret
      aria-label="Imagen del comprobante"
      className="fixed inset-0 z-[80] bg-tinta"
      style={{ width: '100vw', height: '100dvh' }}
    >
      <button
        type="button"
        onClick={onCerrar}
        className="absolute inset-0 cursor-default"
        aria-label="Cerrar imagen al tocar el fondo"
      />
      <button
        type="button"
        onClick={onCerrar}
        className="absolute z-10 flex size-12 items-center justify-center rounded-full bg-papel/20 text-papel"
        style={{
          top: 'max(0.75rem, env(safe-area-inset-top))',
          right: 'max(0.75rem, env(safe-area-inset-right))',
        }}
        aria-label="Cerrar imagen"
      >
        <X className="size-7" aria-hidden />
      </button>
      <img
        src={url}
        alt="Comprobante de pago"
        className="pointer-events-none absolute inset-0 h-full w-full object-contain"
      />
    </div>
  )

  if (typeof document === 'undefined') return overlay
  return createPortal(overlay, document.body)
}
