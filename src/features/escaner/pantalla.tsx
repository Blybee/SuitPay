import { useCallback, useEffect, useMemo, useState } from 'react'
import { Camera, ScanText, Sparkles } from 'lucide-react'
import { usarSesion } from '../sesion/almacen.ts'
import { usarNotificaciones } from '../notificaciones/almacen.ts'
import { fechaLimaHoy, escucharCobros } from './escuchar-cobros.ts'
import type { CobroDelDia } from './escuchar-cobros.ts'
import { escucharPendientesYape } from './escuchar-pendientes.ts'
import type { PendienteYape } from './escuchar-pendientes.ts'
import { CapturaDeComprobante } from './camara.tsx'
import {
  rutaDeImagen,
  subirImagenDeCobro,
  urlDeImagen,
} from './almacenamiento.ts'
import type { MotorDeEscaneo } from './almacenamiento.ts'
import { leerConSaloOcr } from './salo-ocr.ts'
import { FormularioCierre } from './cierre-caja.tsx'
import { TarjetaCobro } from './tarjeta-cobro.tsx'
import { TarjetaEsperaYape } from './tarjeta-espera.tsx'
import { TarjetaProceso } from './tarjeta-proceso.tsx'
import type { EscaneoPendiente } from './tarjeta-proceso.tsx'
import { VisorDeComprobante } from './visor-comprobante.tsx'
import { desplazamientoDelToastEscaner } from './toast-escaner.ts'
import {
  borrarCobroFn,
  cancelarYapePendienteFn,
  leerSucursalDeCajaFn,
  procesarImagenVisionFn,
  registrarPagoGeminiFn,
  registrarPagoSaloOcrFn,
  resolverYapeDudaFn,
  verificarCobroManualFn,
} from './escaner.funciones.ts'

type Pestana = 'escaner' | 'cierre'
type Modo = 'ocr' | 'ia'
type MotorOcr = 'salo' | 'vision'

function etiquetaMetodoPago(method: string): string {
  const labels: Record<string, string> = {
    yape: 'Yape',
    plin: 'Plin',
    bcp: 'BCP',
    interbank: 'Interbank',
    bbva: 'BBVA',
    pos: 'POS',
    other: 'Otro',
  }
  return labels[method] || method.toUpperCase()
}

function etiquetaMotor(modo: Modo, motor: MotorOcr): string {
  if (modo === 'ia') return 'IA'
  return motor === 'salo' ? 'Salo OCR' : 'OCR'
}

export function PantallaEscaner() {
  const uid = usarSesion((s) => s.uid)
  const rol = usarSesion((s) => s.rol)
  const [sucursal, setSucursal] = useState<'lampa' | 'paruro' | null>(null)
  const [pestana, setPestana] = useState<Pestana>('escaner')
  const [modo, setModo] = useState<Modo>('ocr')
  const [motor, setMotor] = useState<MotorOcr>('salo')
  const [menuMotor, setMenuMotor] = useState(false) // pragma: allowlist secret
  const [camara, setCamara] = useState(false) // pragma: allowlist secret
  const [pendientes, setPendientes] = useState<EscaneoPendiente[]>([])
  const [cobros, setCobros] = useState<CobroDelDia[]>([])
  const [esperas, setEsperas] = useState<PendienteYape[]>([])
  const [visor, setVisor] = useState<string | null>(null)
  const [ahoraMs, setAhoraMs] = useState(() => Date.now())
  const hoy = fechaLimaHoy()
  const avisar = usarNotificaciones((s) => s.mostrar)
  const puedeActuar = rol !== 'jefe'

  useEffect(() => {
    const id = window.setInterval(() => setAhoraMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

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

  useEffect(() => {
    if (!sucursal) return
    const dejarCobros = escucharCobros({
      fechas: [hoy],
      sucursal,
      onDatos: setCobros,
      onError: () =>
        avisar({ tono: 'error', mensaje: 'No se pudieron leer los cobros.' }),
    })
    const dejarEsperas = escucharPendientesYape({
      sucursal,
      onDatos: setEsperas,
      onError: () =>
        avisar({
          tono: 'error',
          mensaje: 'No se pudieron leer las esperas Yape.',
        }),
    })
    return () => {
      dejarCobros()
      dejarEsperas()
    }
  }, [sucursal, hoy, avisar])

  const total = useMemo(
    () => cobros.reduce((suma, cobro) => suma + cobro.amount, 0),
    [cobros],
  )

  const dudaPorCobro = useMemo(() => {
    const map = new Map<string, PendienteYape>()
    for (const row of esperas) {
      if (
        row.origin === 'ocr' &&
        row.status === 'doubt' &&
        row.dailyPaymentId
      ) {
        map.set(row.dailyPaymentId, row)
      }
    }
    return map
  }, [esperas])

  const cobrosVisibles = useMemo(() => {
    const held = new Set(
      esperas
        .filter((row) => row.origin === 'ocr' && row.status === 'waiting')
        .map((row) => row.dailyPaymentId)
        .filter((id): id is string => Boolean(id)),
    )
    const visibles = cobros.filter((cobro) => !held.has(cobro.id))
    const dudosos = visibles.filter((cobro) => dudaPorCobro.has(cobro.id))
    const resto = visibles.filter((cobro) => !dudaPorCobro.has(cobro.id))
    return [...dudosos, ...resto].slice(0, Math.max(5, dudosos.length))
  }, [cobros, dudaPorCobro, esperas])

  const esperasLista = useMemo(
    () =>
      esperas.filter(
        (row) =>
          row.origin === 'ocr' &&
          !(row.status === 'doubt' && row.dailyPaymentId),
      ),
    [esperas],
  )

  const procesar = useCallback(
    async (blob: Blob, previewUrl: string, existente?: EscaneoPendiente) => {
      if (!uid) return
      const id = existente?.id ?? crypto.randomUUID()
      const modoUsado = existente?.modo ?? modo
      const motorUsado: MotorDeEscaneo =
        modoUsado === 'ia' ? 'gemini' : existente ? motor : motor
      setPendientes((prev) => {
        const card: EscaneoPendiente = {
          id,
          previewUrl,
          modo: modoUsado,
          estado: existente?.filePath
            ? modoUsado === 'ia'
              ? 'processing_ai'
              : 'processing_ocr'
            : 'uploading',
          fotoGuardada: Boolean(existente?.filePath),
          blob,
          filePath: existente?.filePath,
        }
        if (prev.some((item) => item.id === id)) {
          return prev.map((item) => (item.id === id ? card : item))
        }
        return [card, ...prev]
      })
      try {
        let filePath = existente?.filePath
        if (!filePath) {
          filePath = rutaDeImagen(motorUsado, uid, Date.now())
          await subirImagenDeCobro(filePath, blob)
          setPendientes((prev) =>
            prev.map((item) =>
              item.id === id
                ? {
                    ...item,
                    filePath,
                    fotoGuardada: true, // pragma: allowlist secret
                    estado:
                      modoUsado === 'ia' ? 'processing_ai' : 'processing_ocr',
                  }
                : item,
            ),
          )
        }
        let respuesta
        if (modoUsado === 'ia') {
          respuesta = await registrarPagoGeminiFn({ data: { filePath } })
        } else if (motor === 'salo') {
          const texto = await leerConSaloOcr(blob)
          respuesta = await registrarPagoSaloOcrFn({
            data: { filePath, rawText: texto },
          })
        } else {
          respuesta = await procesarImagenVisionFn({ data: { filePath } })
        }
        if (!respuesta.ok) {
          throw new Error(respuesta.error?.mensaje ?? 'Error de reconocimiento')
        }
        if (respuesta.resultado === 'unrecognized') {
          throw new Error('Error de reconocimiento')
        }
        setPendientes((prev) => prev.filter((item) => item.id !== id))
        avisar({ tono: 'exito', mensaje: 'Cobro registrado.' })
      } catch (error) {
        const mensaje =
          error instanceof Error && error.message
            ? error.message === 'Error de reconocimiento' ||
              error.message.includes('reconoc')
              ? 'Error de reconocimiento'
              : error.message
            : 'Error de reconocimiento'
        const visible =
          mensaje.includes('voz') ||
          mensaje.includes('PDF') ||
          mensaje.includes('module specifier') ||
          mensaje.includes('runonweb')
            ? 'Error de reconocimiento'
            : mensaje
        setPendientes((prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, estado: 'error', error: visible }
              : item,
          ),
        )
      }
    },
    [uid, modo, motor, avisar],
  )

  async function abrirFoto(cobro: CobroDelDia): Promise<void> {
    if (!cobro.imageUrl) return
    if (cobro.imageUrl.startsWith('gs://')) {
      const path = cobro.imageUrl.replace(/^gs:\/\/[^/]+\//, '')
      try {
        setVisor(await urlDeImagen(path))
      } catch {
        avisar({ tono: 'error', mensaje: 'No se pudo abrir la foto.' })
      }
      return
    }
    setVisor(cobro.imageUrl)
  }

  const hayLista =
    pendientes.length > 0 ||
    cobrosVisibles.length > 0 ||
    esperasLista.length > 0 ||
    dudaPorCobro.size > 0

  useEffect(() => {
    const raiz = document.documentElement
    const colocar = () => {
      const pestanas = document.querySelector(
        '[aria-label="Sección del escáner"]',
      )
      if (!(pestanas instanceof HTMLElement)) return
      const fondoDe = (selector: string): number | null => {
        const nodo = document.querySelector(selector)
        return nodo instanceof HTMLElement
          ? nodo.getBoundingClientRect().bottom
          : null
      }
      const bajo = desplazamientoDelToastEscaner({
        anchoVentana: window.innerWidth,
        fondoPestanas: pestanas.getBoundingClientRect().bottom,
        fondoMontoTotal: fondoDe('[data-monto-total-dia]'),
        fondoSelector: fondoDe('[data-selector-ocr-ia]'),
        fondoTarjetaTotal: fondoDe('[data-tarjeta-total-dia]'),
        fondoBotonEscanear: fondoDe('[data-boton-escanear]'),
        fondoUltimosPagos: fondoDe('[data-ultimos-pagos]'),
      })
      if (bajo === null) {
        raiz.removeAttribute('data-escaner-toasts')
        raiz.style.removeProperty('--escaner-toast-top')
        return
      }
      raiz.setAttribute('data-escaner-toasts', '')
      raiz.style.setProperty('--escaner-toast-top', `${bajo}px`)
    }
    colocar()
    const marco = window.requestAnimationFrame(colocar)
    window.addEventListener('resize', colocar)
    document.addEventListener('scroll', colocar, {
      passive: true, // pragma: allowlist secret
      capture: true, // pragma: allowlist secret
    })
    return () => {
      window.cancelAnimationFrame(marco)
      window.removeEventListener('resize', colocar)
      document.removeEventListener('scroll', colocar, true) // pragma: allowlist secret
      raiz.removeAttribute('data-escaner-toasts')
      raiz.style.removeProperty('--escaner-toast-top')
    }
  }, [pestana])

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-4">
      <div
        role="tablist"
        aria-label="Sección del escáner"
        className="mx-auto inline-flex rounded-full bg-papel p-1 shadow-md"
      >
        {(
          [
            ['escaner', 'Escáner'],
            ['cierre', 'Cierre'],
          ] as const
        ).map(([id, label]) => {
          const activa = pestana === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activa}
              onClick={() => setPestana(id)}
              className={`min-w-[8.25rem] rounded-full px-6 py-2.5 text-sm font-semibold sm:min-w-[10.5rem] ${
                activa ? 'bg-tinta text-papel' : 'text-tinta'
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>

      {pestana === 'escaner' ? (
        <>
          <div
            data-tarjeta-total-dia=""
            className="flex items-center justify-between gap-4 rounded-2xl bg-papel p-6 shadow-sm"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-desvaida">Total del Día</p>
              <p
                data-monto-total-dia=""
                className="my-2 text-5xl font-bold text-tinta"
              >
                S/ {total.toFixed(2)}
              </p>
              <p className="text-sm text-desvaida">
                {cobros.length}{' '}
                {cobros.length === 1 ? 'pago registrado' : 'pagos registrados'}
              </p>
            </div>
            <div
              data-selector-ocr-ia=""
              className="relative flex flex-col gap-1"
            >
              <button
                type="button"
                aria-pressed={modo === 'ocr'}
                aria-label="OCR"
                onClick={() => {
                  if (modo === 'ocr') setMenuMotor((v) => !v)
                  else {
                    setModo('ocr')
                    setMenuMotor(false) // pragma: allowlist secret
                  }
                }}
                className={`rounded-xl p-2 ${
                  modo === 'ocr' ? 'bg-tinta text-papel' : 'bg-mesa text-tinta'
                }`}
              >
                <ScanText className="size-5" />
              </button>
              <button
                type="button"
                aria-pressed={modo === 'ia'}
                aria-label="IA"
                onClick={() => {
                  setModo('ia')
                  setMenuMotor(false) // pragma: allowlist secret
                }}
                className={`rounded-xl p-2 ${
                  modo === 'ia' ? 'bg-tinta text-papel' : 'bg-mesa text-tinta'
                }`}
              >
                <Sparkles className="size-5" />
              </button>
              {modo === 'ocr' && menuMotor ? (
                <div
                  role="listbox"
                  aria-label="Motor OCR"
                  className="absolute right-full top-0 z-20 mr-2 w-40 rounded-lg border border-borde bg-papel py-1 shadow-md"
                >
                  {(
                    [
                      ['salo', 'Salo OCR'],
                      ['vision', 'Vision'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="option"
                      aria-selected={motor === id}
                      className={`block w-full px-3 py-2 text-left text-sm ${
                        motor === id ? 'bg-mesa font-semibold' : ''
                      }`}
                      onClick={() => {
                        setMotor(id)
                        setMenuMotor(false) // pragma: allowlist secret
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            data-boton-escanear=""
            onClick={() => setCamara(true)} // pragma: allowlist secret
            className="mb-2 flex w-full items-center justify-center gap-3 rounded-2xl bg-tinta py-6 text-xl font-semibold text-papel shadow-sm"
          >
            <Camera className="size-8" />
            <span className="sm:hidden">Escanear</span>
            <span className="hidden sm:inline">Escanear pago</span>
            <span className="text-sm font-medium opacity-90">
              ({etiquetaMotor(modo, motor)})
            </span>
          </button>

          <div className="space-y-3">
            <h3
              data-ultimos-pagos=""
              className="text-lg font-semibold text-tinta"
            >
              Últimos pagos
            </h3>
            {!hayLista ? (
              <div className="rounded-2xl bg-papel p-8 text-center shadow-sm">
                <p className="text-desvaida">No hay pagos registrados hoy</p>
                <p className="mt-2 text-sm text-desvaida">
                  <span className="sm:hidden">
                    Presiona &quot;Escanear&quot; para comenzar
                  </span>
                  <span className="hidden sm:inline">
                    Presiona &quot;Escanear pago&quot; para comenzar
                  </span>
                </p>
              </div>
            ) : (
              <>
                {pendientes.map((item) => (
                  <TarjetaProceso
                    key={item.id}
                    pendiente={item}
                    onCerrar={() =>
                      setPendientes((prev) =>
                        prev.filter((p) => p.id !== item.id),
                      )
                    }
                    onReintentar={() => {
                      if (item.blob)
                        void procesar(item.blob, item.previewUrl, item)
                    }}
                    onVerFoto={() => setVisor(item.previewUrl)}
                  />
                ))}
                {esperasLista.map((espera) => {
                  const ligado = cobros.find(
                    (cobro) => cobro.id === espera.dailyPaymentId,
                  )
                  return (
                    <TarjetaEsperaYape
                      key={espera.id}
                      pendiente={espera}
                      ahoraMs={ahoraMs}
                      puedeActuar={puedeActuar}
                      metodo={
                        ligado
                          ? etiquetaMetodoPago(ligado.paymentMethod)
                          : undefined
                      }
                      leidoPorIa={ligado?.source === 'gemini'}
                      onCancelar={() =>
                        void cancelarYapePendienteFn({
                          data: { pendingId: espera.id },
                        })
                      }
                      onResolver={(notificationId) =>
                        void resolverYapeDudaFn({
                          data: { pendingId: espera.id, notificationId },
                        })
                      }
                    />
                  )
                })}
                {cobrosVisibles.map((cobro) => (
                  <TarjetaCobro
                    key={cobro.id}
                    cobro={cobro}
                    puedeBorrar={puedeActuar}
                    puedeVerificar={puedeActuar}
                    duda={dudaPorCobro.get(cobro.id) ?? null}
                    ahoraMs={ahoraMs}
                    onBorrar={() =>
                      void borrarCobroFn({ data: { paymentId: cobro.id } })
                    }
                    onVerificar={() => {
                      void verificarCobroManualFn({
                        data: { paymentId: cobro.id },
                      }).then((respuesta) => {
                        if (!respuesta.ok) {
                          avisar({
                            tono: 'error',
                            mensaje:
                              respuesta.error?.mensaje ??
                              'No se pudo verificar el cobro. Vuelve a intentarlo.',
                          })
                        }
                      })
                    }}
                    onVerFoto={() => void abrirFoto(cobro)}
                    onResolverDuda={(notificationId) => {
                      const duda = dudaPorCobro.get(cobro.id)
                      if (!duda) return
                      void resolverYapeDudaFn({
                        data: { pendingId: duda.id, notificationId },
                      })
                    }}
                  />
                ))}
              </>
            )}
          </div>
        </>
      ) : (
        <FormularioCierre
          sucursal={sucursal}
          dateKey={hoy}
          transferencias={total}
        />
      )}

      {camara ? (
        <CapturaDeComprobante
          onCerrar={() => setCamara(false)} // pragma: allowlist secret
          onConfirmar={({ blob, previewUrl }) => {
            setCamara(false) // pragma: allowlist secret
            void procesar(blob, previewUrl)
          }}
        />
      ) : null}

      {visor ? (
        <VisorDeComprobante url={visor} onCerrar={() => setVisor(null)} />
      ) : null}
    </div>
  )
}
