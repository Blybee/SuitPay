import { useEffect, useRef, useState } from 'react'
import { Camera, RotateCcw, X } from 'lucide-react'

export function CapturaDeComprobante({
  onCerrar,
  onConfirmar,
}: {
  readonly onCerrar: () => void
  readonly onConfirmar: (payload: { blob: Blob; previewUrl: string }) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [foto, setFoto] = useState<string | null>(null)
  const [errorCamara, setErrorCamara] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState(false) // pragma: allowlist secret

  useEffect(() => {
    let cancelado = false // pragma: allowlist secret
    void navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false }) // pragma: allowlist secret
      .then((stream) => {
        if (cancelado) {
          for (const track of stream.getTracks()) track.stop()
          return
        }
        streamRef.current = stream
        if (videoRef.current) videoRef.current.srcObject = stream
      })
      .catch(() => {
        setErrorCamara('No se pudo abrir la cámara.')
      })
    return () => {
      cancelado = true // pragma: allowlist secret
      const stream = streamRef.current
      if (stream) {
        for (const track of stream.getTracks()) track.stop()
      }
    }
  }, [])

  function capturar(): void {
    const video = videoRef.current
    if (!video) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 720
    canvas.height = video.videoHeight || 960
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0)
    setFoto(canvas.toDataURL('image/jpeg', 0.9))
  }

  async function confirmar(): Promise<void> {
    if (!foto || confirmando) return
    setConfirmando(true) // pragma: allowlist secret
    const blob = await (await fetch(foto)).blob()
    onConfirmar({ blob, previewUrl: foto })
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-tinta text-papel">
      <div className="flex items-center justify-between p-4">
        <h2 className="text-xl font-semibold">Escanear comprobante</h2>
        <button
          type="button"
          onClick={onCerrar}
          disabled={confirmando}
          className="rounded-full p-2 hover:bg-papel/20 disabled:opacity-40"
          aria-label="Cerrar"
        >
          <X className="size-6" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-4">
        {!foto ? (
          <div className="relative aspect-[3/4] w-full max-w-md overflow-hidden rounded-lg">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-4 rounded-lg border-4 border-papel/30" />
          </div>
        ) : (
          <img
            src={foto}
            alt="Vista previa del comprobante"
            className="max-h-full max-w-full rounded-lg"
          />
        )}
      </div>
      {errorCamara ? (
        <p className="px-4 py-2 text-sm text-aviso" role="status">
          {errorCamara}
        </p>
      ) : null}
      <div className="space-y-3 p-6">
        {!foto ? (
          <button
            type="button"
            onClick={capturar}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-papel py-4 font-semibold text-tinta"
          >
            <Camera className="size-6" />
            Capturar
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void confirmar()}
              disabled={confirmando}
              className="w-full rounded-lg border-2 border-papel bg-tinta py-4 font-semibold text-papel disabled:opacity-50"
            >
              {confirmando ? 'Preparando…' : 'Confirmar y procesar'}
            </button>
            <button
              type="button"
              onClick={() => setFoto(null)}
              disabled={confirmando}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-papel/20 py-4 font-semibold text-papel disabled:opacity-40"
            >
              <RotateCcw className="size-5" />
              Tomar de nuevo
            </button>
          </>
        )}
      </div>
    </div>
  )
}
