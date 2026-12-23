import { useCallback, useEffect, useMemo, useState } from 'react'
import { usarSesion } from '../sesion/almacen.ts'
import { usarNotificaciones } from '../notificaciones/almacen.ts'
import { Boton } from '../../ui/componentes/primitivas.tsx'
import { VisorDeComprobante } from '../escaner/visor-comprobante.tsx'
import { leerSucursalDeCajaFn } from '../escaner/escaner.funciones.ts'
import type { EstadoDeFotoWhatsApp } from '../../domain/whatsapp/estados.ts'
import {
  cargadorWhatsAppDisponibleFn,
  cargarFotoInternaWhatsAppFn,
  leerImagenFotoWhatsAppFn,
  listarFotosWhatsAppFn,
  marcarFotoWhatsAppFn,
  procesarLoteWhatsAppFn,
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
}

const JPEG_MINIMO =
  '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYwLjMxLjEwMgD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABNAAEBAAAAAAAAAAAAAAAAAAAABgEBAQEAAAAAAAAAAAAAAAAAAAIGEAEAAAAAAAAAAAAAAAAAAAAAEQEAAAAAAAAAAAAAAAAAAAAA/8AAEQgBpAFAAwEiAAIRAAMRAP/aAAwDAQACEQMRAD8AgQFM8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//9k='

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

function etiquetaEstado(estado: EstadoDeFotoWhatsApp): string {
  if (estado === 'es_pago') return 'Es pago'
  if (estado === 'no_es_pago') return 'No es pago'
  return 'Sin revisar'
}

function claveCliente(foto: FotoVista): string {
  const tel = foto.telefono || 'sin-telefono'
  const nom = foto.nombrePerfil || 'Sin nombre'
  return `${tel}·${nom}`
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
  const [lote, setLote] = useState<ResultadoLoteVista[] | null>(null)
  const [ocupado, setOcupado] = useState(false) // pragma: allowlist secret
  const [cargador, setCargador] = useState(false) // pragma: allowlist secret
  const puedeMarcar = rol === 'cajero' || rol === 'administrador'
  const veFiltro = rol === 'administrador' || rol === 'jefe'

  const recargar = useCallback(async () => {
    const respuesta = await listarFotosWhatsAppFn({
      data: {
        sucursal: filtro === 'lampa' || filtro === 'paruro' ? filtro : 'todas',
        sinTienda: filtro === 'sin',
      },
    })
    if (!respuesta.ok) {
      avisar({ tono: 'error', mensaje: 'No se pudieron leer las fotos.' })
      return
    }
    setFotos(leerFotos(respuesta.resultado))
  }, [avisar, filtro])

  useEffect(() => {
    void leerSucursalDeCajaFn().then((respuesta) => {
      const valor =
        respuesta.ok &&
        respuesta.resultado &&
        typeof respuesta.resultado === 'object' &&
        'sucursal' in respuesta.resultado
          ? (respuesta.resultado as { sucursal: unknown }).sucursal
          : null
      if (valor === 'lampa' || valor === 'paruro') setSucursalPropia(valor)
    })
    void cargadorWhatsAppDisponibleFn().then((respuesta) => {
      const disponible =
        respuesta.ok &&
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
    await recargar()
  }

  async function procesar() {
    const ids = [...seleccion]
    if (ids.length === 0) {
      avisar({ tono: 'info', mensaje: 'Selecciona fotos marcadas como pago.' })
      return
    }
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
        items.push({
          fotoId: r.fotoId,
          resultado: typeof r.resultado === 'string' ? r.resultado : 'error',
          motivo: typeof r.motivo === 'string' ? r.motivo : '',
        })
      }
      setLote(items)
      setSeleccion(new Set())
      await recargar()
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
        mensajeId: `wamid.demo-paruro-${ahora}`,
        phoneNumberId: 'demo-phone-paruro',
        nombrePerfil: 'Cliente Paruro',
        telefono: '51900000002',
      },
      {
        mensajeId: `wamid.demo-sin-${ahora}`,
        phoneNumberId: 'demo-phone-desconocido',
        nombrePerfil: 'Sin tienda',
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
    await recargar()
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 overflow-x-hidden px-3 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-cabecera font-bold text-tinta">
          Fotos de WhatsApp
        </h1>
        {sucursalPropia && rol === 'cajero' ? (
          <p className="text-sm text-desvaida">
            {sucursalPropia === 'lampa' ? 'Lampa' : 'Paruro'}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {veFiltro ? (
          <>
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
          </>
        ) : null}
        {puedeMarcar ? (
          <Boton
            tamano="compacto"
            variante="principal"
            disabled={ocupado}
            aria-busy={ocupado}
            onClick={() => void procesar()}
          >
            Procesar
          </Boton>
        ) : null}
        {cargador ? (
          <Boton tamano="compacto" onClick={() => void cargarDemo()}>
            Cargar fotos de prueba
          </Boton>
        ) : null}
      </div>

      {lote ? (
        <div
          className="rounded-2xl bg-papel p-3 shadow-sm"
          data-testid="resultado-lote"
        >
          <p className="text-sm font-bold text-tinta">Resultado del lote</p>
          <ul className="mt-2 space-y-1 text-sm">
            {lote.map((item) => (
              <li key={item.fotoId}>
                {item.fotoId}:{' '}
                {item.resultado === 'registrada'
                  ? 'registrada'
                  : item.resultado === 'en_duda'
                    ? 'en duda'
                    : item.resultado === 'omitida'
                      ? `omitida (${item.motivo})`
                      : `error (${item.motivo})`}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {columnas.length === 0 ? (
        <p className="rounded-2xl bg-papel p-6 text-center text-desvaida">
          No hay fotos para este filtro.
        </p>
      ) : (
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap">
          {columnas.map(([clave, lista]) => {
            const cabeza = lista[0]
            return (
              <section
                key={clave}
                className="w-full min-w-0 rounded-2xl bg-papel p-3 shadow-sm md:w-[18rem]"
              >
                <h2 className="truncate text-sm font-bold text-tinta">
                  {cabeza?.nombrePerfil || 'Sin nombre'}
                </h2>
                <p className="truncate text-xs text-desvaida">
                  {cabeza?.telefono || 'Sin teléfono'}
                  {cabeza?.sucursal
                    ? ` · ${cabeza.sucursal === 'lampa' ? 'Lampa' : 'Paruro'}`
                    : ' · Sin tienda'}
                </p>
                <div className="mt-2 flex flex-col gap-2">
                  {lista.map((foto) => {
                    const puedeElegir =
                      puedeMarcar &&
                      foto.estado === 'es_pago' &&
                      !foto.procesada
                    const marcada = seleccion.has(foto.id)
                    return (
                      <article
                        key={foto.id}
                        className="rounded-xl border border-borde p-2"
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
                              className="h-28 w-full object-cover"
                            />
                          ) : (
                            <span className="flex h-28 items-center justify-center text-xs text-desvaida">
                              {foto.mimeType === 'application/pdf'
                                ? 'PDF'
                                : 'Foto'}
                            </span>
                          )}
                        </button>
                        <p className="mt-1 text-xs text-desvaida">
                          {horaLima(foto.timestampUnix)} ·{' '}
                          {etiquetaEstado(foto.estado)}
                          {foto.procesada ? ' · procesada' : ''}
                        </p>
                        {puedeMarcar ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            <button
                              type="button"
                              className="rounded-full bg-mesa px-2 py-1 text-xs font-bold"
                              onClick={() => void marcar(foto.id, 'es_pago')}
                            >
                              Es pago
                            </button>
                            <button
                              type="button"
                              className="rounded-full bg-mesa px-2 py-1 text-xs font-bold"
                              onClick={() => void marcar(foto.id, 'no_es_pago')}
                            >
                              No es pago
                            </button>
                            {puedeElegir ? (
                              <label className="ml-auto flex items-center gap-1 text-xs">
                                <input
                                  type="checkbox"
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
                                Lote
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
      )}

      {visor ? (
        <VisorDeComprobante url={visor} onCerrar={() => setVisor(null)} />
      ) : null}
    </div>
  )
}
