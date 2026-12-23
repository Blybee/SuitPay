import { useCallback, useEffect, useRef, useState } from 'react'

export function formatoDuracion(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function useGrabadoraDeCierre() {
  const [grabando, setGrabando] = useState(false) // pragma: allowlist secret
  const [durationSec, setDurationSec] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const stopResolverRef = useRef<((blob: Blob | null) => void) | null>(null)

  const limpiar = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    const stream = streamRef.current
    if (stream) {
      for (const track of stream.getTracks()) track.stop()
      streamRef.current = null
    }
    mediaRecorderRef.current = null
  }, [])

  useEffect(() => () => limpiar(), [limpiar])

  const startRecording = useCallback(async () => {
    setError(null)
    setDurationSec(0)
    chunksRef.current = []
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }) // pragma: allowlist secret
      streamRef.current = stream
      const recorder = new MediaRecorder(stream)
      mediaRecorderRef.current = recorder
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        const blob =
          chunksRef.current.length > 0
            ? new Blob(chunksRef.current, {
                type: recorder.mimeType || 'audio/webm',
              })
            : null
        limpiar()
        setGrabando(false) // pragma: allowlist secret
        stopResolverRef.current?.(blob)
        stopResolverRef.current = null
      }
      recorder.start()
      setGrabando(true) // pragma: allowlist secret
      timerRef.current = setInterval(() => {
        setDurationSec((n) => n + 1)
      }, 1000)
    } catch {
      limpiar()
      setError('No se pudo abrir el micrófono.')
    }
  }, [limpiar])

  const stopRecording = useCallback(async (): Promise<Blob | null> => {
    const recorder = mediaRecorderRef.current
    if (!recorder || recorder.state === 'inactive') return null
    return await new Promise((resolve) => {
      stopResolverRef.current = resolve
      recorder.stop()
    })
  }, [])

  const cancelRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      stopResolverRef.current = () => undefined
      recorder.stop()
    } else {
      limpiar()
    }
    setGrabando(false) // pragma: allowlist secret
    setDurationSec(0)
  }, [limpiar])

  return {
    grabando,
    durationSec,
    error,
    startRecording,
    stopRecording,
    cancelRecording,
  }
}
