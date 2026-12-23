import { useCallback, useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { usarSesion } from '../sesion/almacen.ts'
import { usarNotificaciones } from '../notificaciones/almacen.ts'
import { Boton } from '../../ui/componentes/primitivas.tsx'
import { Modal } from '../../ui/componentes/Modal.tsx'
import { VisorDeComprobante } from '../escaner/visor-comprobante.tsx'
import { leerSucursalDeCajaFn } from '../escaner/escaner.funciones.ts'
import type { EstadoDeFotoWhatsApp } from '../../domain/whatsapp/estados.ts'
import {
  etiquetaProcesar,
  lineaResultadoLote,
  tituloClienteFoto,
} from '../../domain/whatsapp/presentacion.ts'
import {
  cargadorWhatsAppDisponibleFn,
  cargarFotoInternaWhatsAppFn,
  leerImagenFotoWhatsAppFn,
  listarFotosWhatsAppFn,
  marcarFotoWhatsAppFn,
  procesarLoteWhatsAppFn,
  quitarFotoWhatsAppFn,
} from './whatsapp.funciones.ts'

interface FotoVista {
  readonly id: string
  readonly nombrePerfil: string
  readonly telefono: string
  readonly timestampUnix: number
  readonly sucursal: 'lampa' | 'paruro' | null
  readonly estado: EstadoDeFotoWhatsApp
  readonly procesada: boolean
  readonly mimeType: string
}

interface ResultadoLoteVista {
  readonly fotoId: string
  readonly resultado: string
  readonly motivo: string
  readonly nombrePerfil: string
  readonly telefono: string
  readonly timestampUnix: number
}

const JPEG_MINIMO =
  '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYwLjMxLjEwMgD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABNAAEBAAAAAAAAAAAAAAAAAAAABgEBAQEAAAAAAAAAAAAAAAAAAAIGEAEAAAAAAAAAAAAAAAAAAAAAEQEAAAAAAAAAAAAAAAAAAAAA/8AAEQgBpAFAAwEiAAIRAAMRAP/aAAwDAQACEQMRAD8AgQFM8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//9k='

function horaLima(unix: number): string {
  if (!unix) return '—'
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(unix * 1000))
}

function horaCortaLima(unix: number): string {
  if (!unix) return '—'
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(unix * 1000))
}

function etiquetaEstado(estado: EstadoDeFotoWhatsApp): string {
  if (estado === 'es_pago') return 'Es pago'
  if (estado === 'no_es_pago') return 'No es pago'
  return 'Sin revisar'
}

function claveCliente(foto: FotoVista): string {
  const tel = foto.telefono || 'sin-telefono'
  const nom = tituloClienteFoto(foto.nombrePerfil)
  return `${tel}·${nom}`
}

function BotonQuitarFoto({
  etiqueta,
  onPedir,
}: {
  readonly etiqueta: string
  readonly onPedir: () => void
}) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-borde bg-papel text-desvaida transition-[color,background-color,border-color] duration-rapida ease-salida hover:border-tinta/40 hover:bg-mesa hover:text-tinta focus-visible:border-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tinta/10 motion-reduce:transition-none"
      onClick={onPedir}
    >
      <X className="size-4" aria-hidden />
    </button>
  )
}

function leerFotos(resultado: unknown): FotoVista[] {
  if (!Array.isArray(resultado)) return []
  const fotos: FotoVista[] = []
  for (const item of resultado) {
    if (item === null || typeof item !== 'object') continue
    const f = item as Record<string, unknown>
    if (typeof f.id !== 'string') continue
    const estado = f.estado
    if (
      estado !== 'sin_revisar' &&
      estado !== 'es_pago' &&
      estado !== 'no_es_pago'
    ) {
      continue
    }
    fotos.push({
      id: f.id,
      nombrePerfil: typeof f.nombrePerfil === 'string' ? f.nombrePerfil : '',
      telefono: typeof f.telefono === 'string' ? f.telefono : '',
      timestampUnix: typeof f.timestampUnix === 'number' ? f.timestampUnix : 0,
      sucursal:
        f.sucursal === 'lampa' || f.sucursal === 'paruro' ? f.sucursal : null,
      estado,
      procesada: f.procesada === true,
      mimeType: typeof f.mimeType === 'string' ? f.mimeType : 'image/jpeg',
    })
  }
  return fotos
}

export function TableroWhatsApp() {
  const rol = usarSesion((s) => s.rol)
  const avisar = usarNotificaciones((s) => s.mostrar)
  const [fotos, setFotos] = useState<FotoVista[]>([])
  const [sucursalPropia, setSucursalPropia] = useState<'lampa' | 'paruro' | ''>(
    '',
  )
  const [filtro, setFiltro] = useState<'todas' | 'lampa' | 'paruro' | 'sin'>(
    'todas',
  )
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set())
  const [miniaturas, setMiniaturas] = useState<Record<string, string>>({})
  const [visor, setVisor] = useState<string | null>(null)
  const [fotoAQuitar, setFotoAQuitar] = useState<string | null>(null)
  const [quitando, setQuitando] = useState(false) // pragma: allowlist secret
  const [lote, setLote] = useState<ResultadoLoteVista[] | null>(null)
  const [ocupado, setOcupado] = useState(false) // pragma: allowlist secret
  const [cargador, setCargador] = useState(false) // pragma: allowlist secret
  const [carga, setCarga] = useState<'cargando' | 'listo' | 'error'>('cargando')
  const puedeMarcar = rol === 'cajero' || rol === 'administrador'
  const veFiltro = rol === 'administrador' || rol === 'jefe'
  const nSeleccion = seleccion.size
  const procesarDeshabilitado =
    ocupado || nSeleccion === 0 || carga !== 'listo' || fotos.length === 0

  const recargar = useCallback(
    async (opciones?: { silencioso?: boolean }) => {
      if (!opciones?.silencioso) setCarga('cargando')
      try {
        const respuesta = await listarFotosWhatsAppFn({
          data: {
            sucursal:
              filtro === 'lampa' || filtro === 'paruro' ? filtro : 'todas',
            sinTienda: filtro === 'sin',
          },
        })
        if (!respuesta.ok) {
          setCarga('error')
          return
        }
        const siguientes = leerFotos(respuesta.resultado)
        setFotos(siguientes)
        setSeleccion((prev) => {
          const vigentes = new Set(
            siguientes
              .filter((foto) => foto.estado === 'es_pago' && !foto.procesada)
              .map((foto) => foto.id),
          )
          return new Set([...prev].filter((id) => vigentes.has(id)))
        })
        setCarga('listo')
      } catch {
        setCarga('error')
      }
    },
    [filtro],
  )

  useEffect(() => {
    document.documentElement.dataset.tableroWhatsapp = '1'
    return () => {
      delete document.documentElement.dataset.tableroWhatsapp
    }
  }, [])

  useEffect(() => {
    void leerSucursalDeCajaFn().then((respuesta) => {
      const valor =
        respuesta?.ok &&
        respuesta.resultado &&
        typeof respuesta.resultado === 'object' &&
        'sucursal' in respuesta.resultado
          ? (respuesta.resultado as { sucursal: unknown }).sucursal
          : null
      if (valor === 'lampa' || valor === 'paruro') setSucursalPropia(valor)
    })
    void cargadorWhatsAppDisponibleFn().then((respuesta) => {
      const disponible =
        respuesta?.ok &&
        respuesta.resultado &&
        typeof respuesta.resultado === 'object' &&
        'disponible' in respuesta.resultado &&
        (respuesta.resultado as { disponible: unknown }).disponible === true
      setCargador(
        Boolean(disponible) && (rol === 'administrador' || rol === 'jefe'),
      )
    })
  }, [rol])

  useEffect(() => {
    void recargar()
  }, [recargar])

  useEffect(() => {
    if (fotoAQuitar === null) return
    document.querySelector<HTMLButtonElement>('[data-cancelar-quitar]')?.focus()
  }, [fotoAQuitar])

  useEffect(() => {
    let cancelado = false // pragma: allowlist secret
    async function cargarMiniaturas() {
      const siguientes: Record<string, string> = {}
      for (const foto of fotos) {
        if (foto.mimeType === 'application/pdf') continue
        const respuesta = await leerImagenFotoWhatsAppFn({
          data: { fotoId: foto.id },
        })
        if (
          !respuesta.ok ||
          !respuesta.resultado ||
          typeof respuesta.resultado !== 'object'
        ) {
          continue
        }
        const r = respuesta.resultado as {
          mimeType?: unknown
          base64?: unknown
        }
        if (typeof r.base64 !== 'string' || typeof r.mimeType !== 'string') {
          continue
        }
        siguientes[foto.id] = `data:${r.mimeType};base64,${r.base64}`
      }
      if (!cancelado) setMiniaturas(siguientes)
    }
    void cargarMiniaturas()
    return () => {
      cancelado = true
    }
  }, [fotos])

  const columnas = useMemo(() => {
    const mapa = new Map<string, FotoVista[]>()
    for (const foto of fotos) {
      const clave = claveCliente(foto)
      const lista = mapa.get(clave) ?? []
      lista.push(foto)
      mapa.set(clave, lista)
    }
    return [...mapa.entries()]
  }, [fotos])

  async function marcar(fotoId: string, estado: EstadoDeFotoWhatsApp) {
    const respuesta = await marcarFotoWhatsAppFn({ data: { fotoId, estado } })
    if (!respuesta.ok) {
      avisar({ tono: 'error', mensaje: 'No se pudo marcar la foto.' })
      return
    }
    await recargar({ silencioso: true })
  }

  async function confirmarQuitar() {
    if (fotoAQuitar === null || quitando) return
    setQuitando(true)
    try {
      const respuesta = await quitarFotoWhatsAppFn({
        data: { fotoId: fotoAQuitar },
      })
      if (!respuesta.ok) {
        avisar({ tono: 'error', mensaje: 'No se pudo quitar la foto.' })
        return
      }
      setFotoAQuitar(null)
      await recargar({ silencioso: true })
    } catch {
      avisar({ tono: 'error', mensaje: 'No se pudo quitar la foto.' })
    } finally {
      setQuitando(false) // pragma: allowlist secret
    }
  }

  async function procesar() {
    const ids = [...seleccion]
    if (ids.length === 0) return
    const porId = new Map(fotos.map((foto) => [foto.id, foto]))
    setOcupado(true)
    try {
      const respuesta = await procesarLoteWhatsAppFn({
        data: { fotoIds: ids, modo: 'ia' },
      })
      if (!respuesta.ok || !Array.isArray(respuesta.resultado)) {
        avisar({ tono: 'error', mensaje: 'El lote no se pudo procesar.' })
        return
      }
      const items: ResultadoLoteVista[] = []
      for (const item of respuesta.resultado) {
        if (item === null || typeof item !== 'object') continue
        const r = item as Record<string, unknown>
        if (typeof r.fotoId !== 'string') continue
        const foto = porId.get(r.fotoId)
        items.push({
          fotoId: r.fotoId,
          resultado: typeof r.resultado === 'string' ? r.resultado : 'error',
          motivo: typeof r.motivo === 'string' ? r.motivo : '',
          nombrePerfil: foto?.nombrePerfil ?? '',
          telefono: foto?.telefono ?? '',
          timestampUnix: foto?.timestampUnix ?? 0,
        })
      }
      setLote(items)
      setSeleccion(new Set())
      await recargar({ silencioso: true })
    } catch {
      avisar({ tono: 'error', mensaje: 'El lote no se pudo procesar.' })
    } finally {
      setOcupado(false) // pragma: allowlist secret
    }
  }

  async function cargarDemo() {
    const ahora = Math.floor(Date.now() / 1000)
    const muestras = [
      {
        mensajeId: `wamid.demo-lampa-${ahora}`,
        phoneNumberId: 'demo-phone-lampa',
        nombrePerfil: 'Cliente Lampa',
        telefono: '51900000001',
      },
      {
        mensajeId: `wamid.demo-lampa-b-${ahora}`,
        phoneNumberId: 'demo-phone-lampa',
        nombrePerfil: 'Cliente Lampa 2',
        telefono: '51900000004',
      },
      {
        mensajeId: `wamid.demo-paruro-${ahora}`,
        phoneNumberId: 'demo-phone-paruro',
        nombrePerfil: 'Cliente Paruro',
        telefono: '51900000002',
      },
      {
        mensajeId: `wamid.demo-sin-${ahora}`,
        phoneNumberId: 'demo-phone-desconocido',
        nombrePerfil: '',
        telefono: '51900000003',
      },
    ]
    for (const muestra of muestras) {
      await cargarFotoInternaWhatsAppFn({
        data: {
          ...muestra,
          mimeType: 'image/jpeg',
          base64: JPEG_MINIMO,
        },
      })
    }
    await recargar({ silencioso: true })
  }

  const botonProcesar = puedeMarcar ? (
    <Boton
      tamano="compacto"
      variante="principal"
      disabled={procesarDeshabilitado}
      aria-busy={ocupado}
      onClick={() => void procesar()}
    >
      {etiquetaProcesar(nSeleccion)}
    </Boton>
  ) : null

  const vacioCajero = rol === 'cajero' || filtro === 'todas'
  const textoVacio = vacioCajero
    ? 'Todavía no llegaron fotos de WhatsApp'
    : 'No hay fotos para este filtro.'

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 overflow-x-hidden px-4 py-4 pb-24 md:pb-4">
      <div data-cabecera-whatsapp="" className="flex items-center gap-3">
        <h1 className="mr-auto min-w-0 text-cabecera font-bold text-tinta">
          Fotos de WhatsApp
        </h1>
        {sucursalPropia && rol === 'cajero' ? (
          <p className="hidden text-sm text-desvaida sm:block">
            {sucursalPropia === 'lampa' ? 'Lampa' : 'Paruro'}
          </p>
        ) : null}
        <div className="hidden md:block">{botonProcesar}</div>
      </div>

      {veFiltro ? (
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['todas', 'Todas'],
              ['lampa', 'Lampa'],
              ['paruro', 'Paruro'],
              ['sin', 'Sin tienda'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFiltro(id)}
              className={`rounded-full px-3 py-1.5 text-sm font-bold transition-colors duration-rapida ease-salida ${
                filtro === id ? 'bg-tinta text-papel' : 'bg-papel text-tinta'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {lote ? (
        <div
          className="rounded-2xl bg-papel p-3 shadow-sm"
          data-testid="resultado-lote"
        >
          <p className="text-sm font-bold text-tinta">Resultado del lote</p>
          <ul className="mt-2 space-y-1 text-sm">
            {lote.map((item) => (
              <li key={item.fotoId}>
                {lineaResultadoLote({
                  nombrePerfil: item.nombrePerfil,
                  telefono: item.telefono,
                  hora: horaCortaLima(item.timestampUnix),
                  resultado: item.resultado,
                  motivo: item.motivo,
                })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {carga === 'cargando' ? (
        <p
          className="rounded-2xl bg-papel p-6 text-center text-desvaida"
          role="status"
          aria-busy="true"
        >
          Cargando fotos…
        </p>
      ) : null}

      {carga === 'error' ? (
        <div
          className="flex flex-col items-center gap-3 rounded-2xl bg-papel p-6 text-center"
          role="alert"
        >
          <p className="text-tinta">No se pudieron leer las fotos.</p>
          <Boton tamano="compacto" onClick={() => void recargar()}>
            Reintentar
          </Boton>
        </div>
      ) : null}

      {carga === 'listo' && columnas.length === 0 ? (
        <p className="rounded-2xl bg-papel p-6 text-center text-desvaida">
          {textoVacio}
        </p>
      ) : null}

      {carga === 'listo' && columnas.length > 0 ? (
        <div
          data-rejilla-fotos=""
          className={
            puedeMarcar
              ? 'grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3'
              : 'grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3'
          }
        >
          {columnas.map(([clave, lista]) => {
            const cabeza = lista[0]
            const titulo = tituloClienteFoto(cabeza?.nombrePerfil ?? '')
            const telefono = cabeza?.telefono || 'Sin teléfono'
            const tienda = cabeza?.sucursal
              ? cabeza.sucursal === 'lampa'
                ? 'Lampa'
                : 'Paruro'
              : 'Sin tienda'
            const unica = lista.length === 1 ? lista[0] : undefined
            return (
              <section
                key={clave}
                className="min-w-0 rounded-2xl bg-papel p-3 shadow-sm"
              >
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-bold text-tinta">
                      {titulo}
                    </h2>
                    <p className="truncate text-xs text-desvaida">
                      {telefono} · {tienda}
                    </p>
                  </div>
                  {puedeMarcar && unica !== undefined && !unica.procesada ? (
                    <BotonQuitarFoto
                      etiqueta="Quitar foto"
                      onPedir={() => setFotoAQuitar(unica.id)}
                    />
                  ) : null}
                </div>
                <div className="mt-2 flex flex-col gap-2">
                  {lista.map((foto) => {
                    const puedeElegir =
                      puedeMarcar &&
                      foto.estado === 'es_pago' &&
                      !foto.procesada
                    const marcada = seleccion.has(foto.id)
                    const quitarEnFoto =
                      puedeMarcar && lista.length > 1 && !foto.procesada
                    return (
                      <article
                        key={foto.id}
                        className="relative rounded-xl border border-borde p-2"
                      >
                        <button
                          type="button"
                          className="block w-full overflow-hidden rounded-lg bg-mesa"
                          onClick={() => {
                            const url = miniaturas[foto.id]
                            if (url) setVisor(url)
                          }}
                        >
                          {miniaturas[foto.id] ? (
                            <img
                              src={miniaturas[foto.id]}
                              alt="Foto recibida"
                              className="mx-auto max-h-72 w-full object-contain"
                            />
                          ) : (
                            <span className="flex h-40 items-center justify-center text-xs text-desvaida">
                              {foto.mimeType === 'application/pdf'
                                ? 'PDF'
                                : 'Foto'}
                            </span>
                          )}
                        </button>
                        {quitarEnFoto ? (
                          <div className="absolute top-2 right-2 z-10">
                            <BotonQuitarFoto
                              etiqueta={`Quitar foto de ${horaCortaLima(foto.timestampUnix)}`}
                              onPedir={() => setFotoAQuitar(foto.id)}
                            />
                          </div>
                        ) : null}
                        <p className="mt-1 flex flex-wrap items-baseline gap-x-1 text-xs text-desvaida">
                          <span>{horaLima(foto.timestampUnix)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="whitespace-nowrap">
                            {etiquetaEstado(foto.estado)}
                            {foto.procesada ? ' · procesada' : ''}
                          </span>
                        </p>
                        {puedeMarcar && !foto.procesada ? (
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              aria-pressed={foto.estado === 'es_pago'}
                              className={`shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-xs font-bold transition-colors duration-rapida ease-salida ${
                                foto.estado === 'es_pago'
                                  ? 'bg-tinta text-papel'
                                  : 'bg-mesa text-tinta'
                              }`}
                              onClick={() => void marcar(foto.id, 'es_pago')}
                            >
                              Es pago
                            </button>
                            <button
                              type="button"
                              aria-pressed={foto.estado === 'no_es_pago'}
                              className={`shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-xs font-bold transition-colors duration-rapida ease-salida ${
                                foto.estado === 'no_es_pago'
                                  ? 'bg-tinta text-papel'
                                  : 'bg-mesa text-tinta'
                              }`}
                              onClick={() => void marcar(foto.id, 'no_es_pago')}
                            >
                              No es pago
                            </button>
                            {puedeElegir ? (
                              <label className="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-tinta">
                                <input
                                  type="checkbox"
                                  className="size-4 accent-tinta"
                                  checked={marcada}
                                  onChange={() => {
                                    setSeleccion((prev) => {
                                      const next = new Set(prev)
                                      if (next.has(foto.id))
                                        next.delete(foto.id)
                                      else next.add(foto.id)
                                      return next
                                    })
                                  }}
                                />
                                Incluir
                              </label>
                            ) : null}
                          </div>
                        ) : null}
                      </article>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      ) : null}

      {cargador ? (
        <aside className="mt-4 rounded-2xl border border-dashed border-borde bg-papel p-3">
          <p className="text-xs text-desvaida">
            Herramienta de prueba. Solo aparece en emulador o desarrollo, no en
            producción.
          </p>
          <Boton
            className="mt-2"
            tamano="compacto"
            onClick={() => void cargarDemo()}
          >
            Cargar fotos de prueba
          </Boton>
        </aside>
      ) : null}

      {puedeMarcar ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-borde bg-mesa/95 px-4 py-3 md:hidden">
          <div className="mx-auto flex max-w-6xl justify-end">
            {botonProcesar}
          </div>
        </div>
      ) : null}

      {visor ? (
        <VisorDeComprobante url={visor} onCerrar={() => setVisor(null)} />
      ) : null}

      <Modal
        abierta={fotoAQuitar !== null}
        alCambiar={(ahora) => {
          if (!ahora && !quitando) setFotoAQuitar(null)
        }}
        titulo="¿Quitar esta foto?"
        noSeCierraSola={quitando}
        pie={
          <>
            <Boton
              data-cancelar-quitar=""
              variante="discreto"
              disabled={quitando}
              onClick={() => setFotoAQuitar(null)}
            >
              Cancelar
            </Boton>
            <Boton
              variante="peligro"
              disabled={quitando}
              aria-busy={quitando}
              onClick={() => void confirmarQuitar()}
            >
              Quitar
            </Boton>
          </>
        }
      >
        <p className="text-sm text-desvaida">
          Sale del tablero. El archivo no se borra.
        </p>
      </Modal>
    </div>
  )
}
