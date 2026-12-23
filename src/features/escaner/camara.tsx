import { useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, X } from 'lucide-react'
import { Boton } from '../../ui/componentes/primitivas.tsx'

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
        setErrorCamara('No se pudo abrir la cámara. Elige una foto.')
      })
    return () => {
      cancelado = true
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
    canvas.width = video.videoWidth || 1280
    canvas.height = video.videoHeight || 720
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0)
    setFoto(canvas.toDataURL('image/jpeg', 0.9))
  }

  async function confirmar(): Promise<void> {
    if (!foto) return
    const blob = await (await fetch(foto)).blob()
    onConfirmar({ blob, previewUrl: foto })
  }

  async function desdeArchivo(archivo: File): Promise<void> {
    const previewUrl = URL.createObjectURL(archivo)
    onConfirmar({ blob: archivo, previewUrl })
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-tinta text-papel">
      <div className="flex items-center justify-between p-3">
        <h2 className="text-cuerpo font-bold">Escanear comprobante</h2>
        <Boton variante="discreto" tamano="icono" onClick={onCerrar} aria-label="Cerrar">
          <X className="size-5" />
        </Boton>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center bg-black">
        {foto ? (
          <img src={foto} alt="Vista previa del comprobante" className="max-h-full max-w-full" />
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="max-h-full max-w-full"
          />
        )}
      </div>
      {errorCamara ? (
        <p className="px-4 py-2 text-sm text-aviso" role="status">
          {errorCamara}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-center gap-2 p-3">
        {foto ? (
          <>
            <Boton variante="secundario" onClick={() => setFoto(null)}>
              Repetir
            </Boton>
            <Boton variante="principal" onClick={() => void confirmar()}>
              Usar foto
            </Boton>
          </>
        ) : (
          <>
            <Boton variante="principal" onClick={capturar}>
              <Camera className="size-4" />
              Capturar
            </Boton>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-borde bg-papel px-4 font-bold text-tinta">
              <ImagePlus className="size-4" />
              Galería
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(evento) => {
                  const archivo = evento.target.files?.[0]
                  if (archivo) void desdeArchivo(archivo)
                }}
              />
            </label>
          </>
        )}
      </div>
    </div>
  )
}
