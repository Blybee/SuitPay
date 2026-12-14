import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, ReactNode } from 'react'
import { BadgeCheck, Loader2, TriangleAlert } from 'lucide-react'
import { agruparAvisos } from '../../domain/sire/cruce.ts'
import { solesEnPantalla } from '../../domain/sire/montos.ts'
import type { AvisoDeCruce } from '../../domain/sire/cruce.ts'
import { CabeceraAdmin } from '../administracion/cabecera-admin.tsx'
import { usarNotificaciones } from '../notificaciones/almacen.ts'
import { Boton } from '../../ui/componentes/primitivas.tsx'
import { EstadoVacio } from '../../ui/componentes/EstadoVacio.tsx'
import { Modal } from '../../ui/componentes/Modal.tsx'
import { claveComprobante, coincideBusqueda } from './busqueda.ts'
import { clasesDeControl, presentacionDeError } from './errores-ui.ts'
import {
  cierreDeCruce,
  contarDiferencias,
  fechaLima,
  fraseComprobantes,
  fraseConDiferencias,
  fraseDeLaPestana,
  fraseFaltanEnSunat,
} from './resumen.ts'
import {
  avisosSireFn,
  consultarTicketSireFn,
  exportarRvieFn,
  guardarCredencialesSireFn,
  guardarProveedorSireFn,
  probarConexionSireFn,
  importarRceFn,
  importarRvieFn,
  leerRceFn,
  leerRvieFn,
  pedirRceFn,
  pedirRvieFn,
  verCredencialesSireFn,
} from './sire.funciones.ts'
import type { VistaDeCredenciales } from './sire.funciones.ts'
import {
  IMPORTADO_EN_DEMO,
  PERIODO_DEMO,
  reiniciarSesionDemo,
  resolverModoDemo,
  sesionDemoSire,
} from './sireDemo.ts'

type Pestana = 'ventas' | 'compras' | 'diferencias' | 'credenciales'
type Libro = 'ventas' | 'compras'
type Accion =
  'pedir' | 'importar' | 'consultar' | 'exportar' | 'proveedor' | 'credenciales'
type OrigenDeError = 'cargar' | 'pedir' | 'consultar'

const PAGINA = 80
const PERIODO = /^\d{4}-(0[1-9]|1[0-2])$/
const CODIGOS_ROJOS = new Set(['base', 'igv', 'total', 'estado'])

const PESTANAS: readonly {
  id: Pestana
  etiqueta: string
  nombre: string
}[] = [
  { id: 'ventas', etiqueta: 'Ventas', nombre: 'Ventas (RVIE)' },
  { id: 'compras', etiqueta: 'Compras', nombre: 'Compras (RCE)' },
  {
    id: 'diferencias',
    etiqueta: 'Diferencias',
    nombre: 'Diferencias del cruce',
  },
  { id: 'credenciales', etiqueta: 'Credenciales', nombre: 'Credenciales SOL' },
]

const TIPOS_DE_AVISO: readonly { id: string; etiqueta: string }[] = [
  { id: 'todos', etiqueta: 'Todos los tipos' },
  { id: 'solo_sunat', etiqueta: 'Falta en SuitPay' },
  { id: 'solo_suitpay', etiqueta: 'Falta en SUNAT' },
  { id: 'monto', etiqueta: 'Monto distinto' },
  { id: 'fecha', etiqueta: 'Fecha distinta' },
  { id: 'estado', etiqueta: 'Estado' },
  { id: 'identidad', etiqueta: 'Identidad' },
]

const ETIQUETA_AVISO: Record<AvisoDeCruce['codigo'], string> = {
  solo_sunat: 'Falta en SuitPay',
  solo_suitpay: 'Falta en SUNAT',
  fecha: 'Fecha',
  documento: 'Documento',
  base: 'Base',
  igv: 'IGV',
  total: 'Total',
  estado: 'Estado',
  proveedor_ausente: 'Proveedor',
  razon_social: 'Razón social',
  tipo_documento: 'Tipo de documento',
}

interface EstadoLibro {
  filas: readonly Record<string, unknown>[]
  avisos: readonly AvisoDeCruce[]
  ticket: string | null
  pendiente: boolean
  importadoEn: string | null
  cargando: boolean
  error: string | null
  errorOrigen: OrigenDeError | null
  periodoCargado: string | null
}

const LIBRO_VACIO: EstadoLibro = {
  filas: [],
  avisos: [],
  ticket: null,
  pendiente: false, // pragma: allowlist secret
  importadoEn: null,
  cargando: false, // pragma: allowlist secret
  error: null,
  errorOrigen: null,
  periodoCargado: null,
}

function libroDesdeDemo(libro: Libro, periodo: string): EstadoLibro {
  if (periodo !== PERIODO_DEMO) {
    return { ...LIBRO_VACIO, periodoCargado: periodo }
  }
  const sesion = sesionDemoSire()
  const filas =
    libro === 'ventas' ? sesion.propuestaVentas() : sesion.propuestaCompras()
  const avisos =
    libro === 'ventas' ? sesion.avisosVentas() : sesion.avisosCompras()
  return {
    filas: filas.map((fila) => ({ ...fila })),
    avisos: agruparAvisos(avisos),
    ticket: null,
    pendiente: false, // pragma: allowlist secret
    importadoEn: IMPORTADO_EN_DEMO,
    cargando: false, // pragma: allowlist secret
    error: null,
    errorOrigen: null,
    periodoCargado: periodo,
  }
}

function librosIniciales(demo?: '1' | '0'): Record<Libro, EstadoLibro> {
  if (demo !== '1') return { ventas: LIBRO_VACIO, compras: LIBRO_VACIO }
  return {
    ventas: libroDesdeDemo('ventas', PERIODO_DEMO),
    compras: LIBRO_VACIO,
  }
}

function descargarZip(nombre: string, zipBase64: string): void {
  const binario = atob(zipBase64)
  const bytes = new Uint8Array(binario.length)
  for (let i = 0; i < binario.length; i += 1) {
    bytes[i] = binario.charCodeAt(i)
  }
  const url = URL.createObjectURL(
    new Blob([bytes], { type: 'application/zip' }),
  )
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre.replace(/\.TXT$/i, '.zip')
  enlace.click()
  URL.revokeObjectURL(url)
}

function resumenDemo(libro: Libro): { filas: number; cierre: string } {
  const sesion = sesionDemoSire()
  const filas =
    libro === 'ventas' ? sesion.propuestaVentas() : sesion.propuestaCompras()
  const avisos = agruparAvisos(
    libro === 'ventas' ? sesion.avisosVentas() : sesion.avisosCompras(),
  )
  return { filas: filas.length, cierre: cierreDeCruce(filas, avisos) }
}

interface DatosDeCredencial {
  usuarioSol: string
  claveSol: string
  clientId: string
  clientSecret: string
}

interface ErroresDeCredencial {
  usuario?: string
  clave?: string
  clientId?: string
  clientSecret?: string
}

const COLUMNAS_LIBRO = 'grid-cols-[7rem_minmax(0,1fr)_6.5rem_7rem_11rem]'

function periodoActual(): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date())
  const anio = partes.find((parte) => parte.type === 'year')?.value ?? '2026'
  const mes = partes.find((parte) => parte.type === 'month')?.value ?? '01'
  return `${anio}-${mes}`
}

function base64De(bytes: Uint8Array): string {
  let texto = ''
  const bloque = 0x2000
  for (let inicio = 0; inicio < bytes.length; inicio += bloque) {
    const trozo = bytes.subarray(inicio, inicio + bloque)
    texto += String.fromCharCode(...trozo)
  }
  return btoa(texto)
}

function leer(fila: Record<string, unknown>, campo: string): string {
  const valor = fila[campo]
  return typeof valor === 'string' || typeof valor === 'number'
    ? String(valor)
    : ''
}

function totalDe(fila: Record<string, unknown>): number {
  const valor = fila['totalCentimos']
  return typeof valor === 'number' ? valor : 0
}

function esDeCredenciales(mensaje: string): boolean {
  return /credenciales SOL|Clave SOL|SUITPAY_SOL|alcance Desktop/i.test(mensaje)
}

function coincideTipo(aviso: AvisoDeCruce, tipo: string): boolean {
  if (tipo === 'todos') return true
  if (tipo === 'monto') {
    return (
      aviso.codigo === 'base' ||
      aviso.codigo === 'igv' ||
      aviso.codigo === 'total'
    )
  }
  if (tipo === 'identidad') {
    return (
      aviso.codigo === 'documento' ||
      aviso.codigo === 'proveedor_ausente' ||
      aviso.codigo === 'razon_social' ||
      aviso.codigo === 'tipo_documento'
    )
  }
  return aviso.codigo === tipo
}

function chipDeFila(
  fila: Record<string, unknown>,
  avisos: readonly AvisoDeCruce[],
): { texto: string; rojo: boolean } | null {
  const id = claveComprobante(leer(fila, 'serie'), leer(fila, 'numero'))
  const propios = avisos.filter(
    (aviso) => claveComprobante(aviso.serie, aviso.numero) === id,
  )
  if (propios.length === 0) return null
  const falta = propios.some((aviso) => aviso.codigo === 'solo_sunat')
  return {
    texto: falta ? 'Falta en SuitPay' : 'Difiere',
    rojo: true, // pragma: allowlist secret
  }
}

function textoConteo(opciones: {
  cargando: boolean
  mostrados: number
  filtrados: number
  total: number
}): string {
  if (opciones.cargando && opciones.total === 0) return '—'
  if (opciones.filtrados !== opciones.total) {
    return `${opciones.filtrados} de ${fraseComprobantes(opciones.total)}`
  }
  if (opciones.mostrados < opciones.total) {
    return `Mostrando ${opciones.mostrados} de ${opciones.total}`
  }
  return fraseComprobantes(opciones.total)
}

export function PanelSire({
  demo: demoProp,
}: {
  demo?: '1' | '0'
} = {}) {
  const mostrar = usarNotificaciones((s) => s.mostrar)
  const [demo, setDemo] = useState(demoProp === '1')
  const [demoListo, setDemoListo] = useState(
    demoProp === '1' || demoProp === '0',
  )
  const [pestana, setPestana] = useState<Pestana>('ventas')
  const [periodo, setPeriodo] = useState(() =>
    demoProp === '1' ? PERIODO_DEMO : periodoActual(),
  )
  const [busqueda, setBusqueda] = useState('')
  const [tipoAviso, setTipoAviso] = useState('todos')
  const [libroFiltro, setLibroFiltro] = useState<'todos' | 'rvie' | 'rce'>(
    'todos',
  )
  const [soloDiferencias, setSoloDiferencias] = useState(false) // pragma: allowlist secret
  const [limite, setLimite] = useState(PAGINA)
  const [recarga, setRecarga] = useState(0)
  const [ocupado, setOcupado] = useState(false) // pragma: allowlist secret
  const [accion, setAccion] = useState<Accion | null>(null)
  const [libros, setLibros] = useState<Record<Libro, EstadoLibro>>(() =>
    librosIniciales(demoProp),
  )
  const [diferencias, setDiferencias] = useState<readonly AvisoDeCruce[]>([])
  const [cargandoDiferencias, setCargandoDiferencias] = useState(false) // pragma: allowlist secret
  const [errorDiferencias, setErrorDiferencias] = useState<string | null>(null)
  const [rechazadas, setRechazadas] = useState<
    readonly { linea: number; motivo: string }[]
  >([])
  const [proveedor, setProveedor] = useState<{
    ruc: string
    razon: string
  } | null>(null)
  const tabs = useRef<Partial<Record<Pestana, HTMLButtonElement | null>>>({})
  const entroEnDemo = useRef(demoProp === '1')
  const periodoValido = PERIODO.test(periodo)

  useLayoutEffect(() => {
    const consulta =
      demoProp === '1' ? '?demo=1' : demoProp === '0' ? '?demo=0' : ''
    const activo = resolverModoDemo(consulta, sessionStorage)
    if (activo && !entroEnDemo.current) setPeriodo(PERIODO_DEMO)
    if (!activo) reiniciarSesionDemo()
    entroEnDemo.current = activo
    setDemo(activo)
    setDemoListo(true)
  }, [demoProp])

  function irA(siguiente: Pestana) {
    setPestana(siguiente)
    setBusqueda('')
    setSoloDiferencias(false) // pragma: allowlist secret
    setLimite(PAGINA)
  }

  useEffect(() => {
    if (!demoListo) return
    if (pestana !== 'ventas' && pestana !== 'compras') return
    if (!periodoValido) return
    const libro = pestana
    if (demo) {
      setLibros((prev) => ({
        ...prev,
        [libro]: libroDesdeDemo(libro, periodo),
      }))
      return
    }
    let vigente = true
    setLibros((prev) => {
      const actual = prev[libro]
      const mismo = actual.periodoCargado === periodo
      return {
        ...prev,
        [libro]: {
          ...actual,
          cargando: true, // pragma: allowlist secret
          error: null,
          errorOrigen: null,
          filas: mismo ? actual.filas : [],
          avisos: mismo ? actual.avisos : [],
        },
      }
    })
    void Promise.all([
      libro === 'ventas'
        ? leerRvieFn({ data: { periodo } })
        : leerRceFn({ data: { periodo } }),
      avisosSireFn({
        data: { periodo, libro: libro === 'ventas' ? 'rvie' : 'rce' },
      }),
    ])
      .then(([propuesta, cruce]) => {
        if (!vigente) return
        if (!propuesta.ok || !cruce.ok) {
          const mensaje = !propuesta.ok
            ? propuesta.error?.mensaje
            : cruce.error?.mensaje
          setLibros((prev) => ({
            ...prev,
            [libro]: {
              ...LIBRO_VACIO,
              error: mensaje ?? 'No se pudo leer la propuesta.',
              errorOrigen: 'cargar',
            },
          }))
          return
        }
        const valor = propuesta.valor
        const importado = valor?.importadoEn ?? ''
        setLibros((prev) => ({
          ...prev,
          [libro]: {
            filas: (valor?.filas ?? []) as unknown as Record<string, unknown>[],
            avisos: agruparAvisos(cruce.valor ?? []),
            ticket: valor?.ticket ?? null,
            pendiente: valor?.pendiente === true, // pragma: allowlist secret
            importadoEn: importado === '' ? null : importado,
            cargando: false, // pragma: allowlist secret
            error: null,
            errorOrigen: null,
            periodoCargado: periodo,
          },
        }))
      })
      .catch(() => {
        if (!vigente) return
        setLibros((prev) => ({
          ...prev,
          [libro]: {
            ...LIBRO_VACIO,
            error: 'No se pudo leer la propuesta.',
            errorOrigen: 'cargar',
          },
        }))
      })
    return () => {
      vigente = false // pragma: allowlist secret
    }
  }, [demoListo, demo, pestana, periodo, periodoValido, recarga])

  useEffect(() => {
    if (!demoListo) return
    if (pestana !== 'diferencias') return
    if (!periodoValido) return
    if (demo) {
      setCargandoDiferencias(false) // pragma: allowlist secret
      setErrorDiferencias(null)
      setDiferencias(
        periodo === PERIODO_DEMO
          ? agruparAvisos(sesionDemoSire().avisos())
          : [],
      )
      return
    }
    let vigente = true // pragma: allowlist secret
    setCargandoDiferencias(true) // pragma: allowlist secret
    setErrorDiferencias(null)
    void avisosSireFn({ data: { periodo, libro: 'todos' } })
      .then((respuesta) => {
        if (!vigente) return
        if (!respuesta.ok || respuesta.valor === undefined) {
          setDiferencias([])
          setErrorDiferencias(
            respuesta.error?.mensaje ?? 'No se pudieron leer las diferencias.',
          )
          return
        }
        setDiferencias(agruparAvisos(respuesta.valor))
      })
      .catch(() => {
        if (!vigente) return
        setErrorDiferencias('No se pudieron leer las diferencias.')
      })
      .finally(() => {
        if (vigente) setCargandoDiferencias(false) // pragma: allowlist secret
      })
    return () => {
      vigente = false // pragma: allowlist secret
    }
  }, [demoListo, demo, pestana, periodo, periodoValido, recarga])

  function anotarError(libro: Libro, mensaje: string, origen: OrigenDeError) {
    setLibros((prev) => ({
      ...prev,
      [libro]: {
        ...prev[libro],
        error: mensaje,
        errorOrigen: origen,
        cargando: false, // pragma: allowlist secret
      },
    }))
  }

  async function correr<T>(
    cual: Accion,
    libro: Libro | null,
    trabajo: () => Promise<
      { ok: boolean; valor?: T; error?: { mensaje: string } } | undefined
    >,
  ): Promise<T | null> {
    setAccion(cual)
    setOcupado(true)
    if (libro !== null) {
      setLibros((prev) => ({
        ...prev,
        [libro]: { ...prev[libro], error: null, errorOrigen: null },
      }))
    }
    try {
      const respuesta = await trabajo()
      if (
        respuesta === undefined ||
        !respuesta.ok ||
        respuesta.valor === undefined
      ) {
        const mensaje = respuesta?.error?.mensaje ?? 'No se pudo completar.'
        if (
          libro !== null &&
          (cual === 'pedir' || cual === 'consultar' || cual === 'importar')
        ) {
          anotarError(libro, mensaje, cual === 'importar' ? 'cargar' : cual)
        }
        return null
      }
      return respuesta.valor
    } catch {
      const mensaje =
        cual === 'pedir' || cual === 'consultar'
          ? 'No se pudo pedir la propuesta a SUNAT. Intenta de nuevo.'
          : 'No se pudo completar.'
      if (libro !== null) {
        anotarError(
          libro,
          mensaje,
          cual === 'pedir' || cual === 'consultar' ? cual : 'cargar',
        )
      }
      return null
    } finally {
      setOcupado(false) // pragma: allowlist secret
      setAccion(null)
    }
  }

  async function importarArchivo(libro: Libro, archivo: File) {
    if (demo) {
      if (periodo === PERIODO_DEMO) {
        const resumen = resumenDemo(libro)
        mostrar({
          tono: 'exito',
          mensaje: `Se cruzaron ${resumen.filas} comprobantes. ${resumen.cierre}`,
        })
      } else {
        mostrar({ tono: 'info', mensaje: 'Sin cruce en este periodo.' })
      }
      setRecarga((n) => n + 1)
      return
    }
    const bytes = new Uint8Array(await archivo.arrayBuffer())
    const esZip =
      archivo.name.toLowerCase().endsWith('.zip') ||
      (bytes[0] === 0x50 && bytes[1] === 0x4b)
    const data = esZip
      ? { periodo, zipBase64: base64De(bytes) }
      : { periodo, texto: new TextDecoder().decode(bytes) }
    const valor = await correr('importar', libro, () =>
      libro === 'ventas' ? importarRvieFn({ data }) : importarRceFn({ data }),
    )
    if (valor === null) return
    setRechazadas(libro === 'compras' ? valor.rechazadas : [])
    const extra =
      valor.rechazadas.length > 0
        ? ` ${valor.rechazadas.length} líneas rechazadas.`
        : ''
    const cierre = cierreDeCruce(
      valor.comprobantes,
      agruparAvisos(valor.avisos),
    )
    mostrar({
      tono: valor.pendiente ? 'info' : 'exito',
      mensaje: valor.pendiente
        ? 'SUNAT todavía arma el archivo. Consulta el mismo ticket.'
        : `Se cruzaron ${valor.filas} comprobantes. ${cierre}${extra}`,
    })
    setRecarga((n) => n + 1)
  }

  async function pedirASunat(libro: Libro) {
    if (demo) {
      if (periodo === PERIODO_DEMO) {
        mostrar({
          tono: 'exito',
          mensaje: `Propuesta importada. ${resumenDemo(libro).cierre}`,
        })
      } else {
        mostrar({ tono: 'info', mensaje: 'Sin cruce en este periodo.' })
      }
      setRecarga((n) => n + 1)
      return
    }
    const valor = await correr('pedir', libro, () =>
      libro === 'ventas'
        ? pedirRvieFn({ data: { periodo } })
        : pedirRceFn({ data: { periodo } }),
    )
    if (valor === null) return
    const cierre = cierreDeCruce(
      valor.comprobantes,
      agruparAvisos(valor.avisos),
    )
    mostrar({
      tono: valor.pendiente ? 'info' : 'exito',
      mensaje: valor.pendiente
        ? 'La propuesta sigue en proceso. Consulta el mismo ticket, sin pedir otro.'
        : `Propuesta importada. ${cierre}`,
    })
    setRecarga((n) => n + 1)
  }

  async function consultar(libro: Libro) {
    if (demo) return
    const valor = await correr('consultar', libro, () =>
      consultarTicketSireFn({
        data: { periodo, libro: libro === 'ventas' ? 'rvie' : 'rce' },
      }),
    )
    if (valor === null) return
    mostrar({
      tono: valor.pendiente ? 'info' : 'exito',
      mensaje: valor.pendiente
        ? 'SUNAT todavía no terminó ese ticket.'
        : `Ticket listo. ${cierreDeCruce(valor.comprobantes, agruparAvisos(valor.avisos))}`,
    })
    setRecarga((n) => n + 1)
  }

  async function exportar() {
    if (demo) {
      setAccion('exportar')
      setOcupado(true) // pragma: allowlist secret
      try {
        const valor = sesionDemoSire().exportarRvie()
        descargarZip(valor.nombre, valor.zipBase64)
        mostrar({
          tono: 'exito',
          mensaje: `ZIP con ${valor.lineas} comprobantes.`,
        })
      } finally {
        setOcupado(false) // pragma: allowlist secret
        setAccion(null)
      }
      return
    }
    const valor = await correr('exportar', 'ventas', () =>
      exportarRvieFn({ data: { periodo } }),
    )
    if (valor === null) return
    descargarZip(valor.nombre, valor.zipBase64)
    mostrar({
      tono: 'exito',
      mensaje:
        valor.omitidos.length === 0
          ? `ZIP con ${valor.lineas} comprobantes.`
          : `ZIP con ${valor.lineas} comprobantes. ${valor.omitidos.length} sin desglose del emisor, no se incluyeron.`,
    })
  }

  async function guardarProveedor(datos: {
    numeroDocumento: string
    razonSocial: string
    tipoDocumento: '0' | '1' | '4' | '6' | '7'
  }): Promise<string | null> {
    setAccion('proveedor')
    setOcupado(true) // pragma: allowlist secret
    try {
      if (demo) {
        sesionDemoSire().registrarProveedor(datos)
        setProveedor(null)
        mostrar({ tono: 'exito', mensaje: 'Proveedor guardado.' })
        setRecarga((n) => n + 1)
        return null
      }
      const respuesta = await guardarProveedorSireFn({ data: datos })
      if (!respuesta.ok || respuesta.valor === undefined) {
        return respuesta.error?.mensaje ?? 'No se pudo guardar el proveedor.'
      }
      setProveedor(null)
      mostrar({ tono: 'exito', mensaje: 'Proveedor guardado.' })
      setRecarga((n) => n + 1)
      return null
    } catch {
      return 'No se pudo guardar el proveedor.'
    } finally {
      setOcupado(false) // pragma: allowlist secret
      setAccion(null)
    }
  }

  function alTecla(evento: KeyboardEvent<HTMLButtonElement>, indice: number) {
    let siguiente = indice
    if (evento.key === 'ArrowRight') siguiente = (indice + 1) % PESTANAS.length
    else if (evento.key === 'ArrowLeft') {
      siguiente = (indice - 1 + PESTANAS.length) % PESTANAS.length
    } else if (evento.key === 'Home') siguiente = 0
    else if (evento.key === 'End') siguiente = PESTANAS.length - 1
    else return
    evento.preventDefault()
    const id = PESTANAS[siguiente]?.id
    if (id === undefined) return
    irA(id)
    tabs.current[id]?.focus()
  }

  const esLibro = pestana === 'ventas' || pestana === 'compras'
  const libroActivo: Libro = pestana === 'compras' ? 'compras' : 'ventas'
  const estado = libros[libroActivo]
  const accionesBloqueadas = !periodoValido || ocupado

  return (
    <div className="flex min-h-full flex-col gap-3 px-2 py-4 sm:px-6">
      <CabeceraAdmin titulo="SIRE" />
      <div
        data-testid="controles-sire"
        className="flex flex-col gap-2 rounded-2xl border border-borde bg-papel px-2 py-3 shadow-sm sm:p-4"
      >
        <div
          role="tablist"
          aria-label="Secciones SIRE"
          className="-mx-2 flex w-[calc(100%+1rem)] flex-nowrap gap-px sm:mx-0 sm:w-full sm:flex-wrap sm:gap-1"
        >
          {PESTANAS.map((item) => {
            const seleccionada = pestana === item.id
            return (
              <button
                key={item.id}
                ref={(nodo) => {
                  tabs.current[item.id] = nodo
                }}
                id={`tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={seleccionada}
                aria-controls={`panel-${item.id}`}
                aria-label={item.nombre}
                tabIndex={seleccionada ? 0 : -1}
                className={`h-9 shrink-0 rounded-full border px-0.5 text-xs font-bold transition-[background-color,color,border-color,box-shadow] duration-rapida ease-salida focus-visible:border-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tinta/10 sm:px-3 sm:text-sm ${
                  seleccionada
                    ? 'border-tinta bg-tinta text-papel'
                    : 'border-borde bg-mesa text-desvaida'
                }`}
                onClick={() => irA(item.id)}
                onKeyDown={(evento) => {
                  const indice = PESTANAS.findIndex(
                    (cada) => cada.id === item.id,
                  )
                  if (indice < 0) return
                  alTecla(evento, indice)
                }}
              >
                {item.etiqueta}
              </button>
            )
          })}
        </div>
        {pestana !== 'credenciales' ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2 lg:flex-nowrap">
            <label
              htmlFor="periodo-sire"
              className="flex shrink-0 items-center gap-2 text-sm whitespace-nowrap text-desvaida"
            >
              Periodo
              <input
                id="periodo-sire"
                className={clasesDeControl(undefined)}
                type="month"
                value={periodo}
                onChange={(evento) => {
                  setPeriodo(evento.target.value)
                  setBusqueda('')
                  setSoloDiferencias(false) // pragma: allowlist secret
                  setLimite(PAGINA)
                  setLibros({ ventas: LIBRO_VACIO, compras: LIBRO_VACIO })
                  setDiferencias([])
                }}
              />
            </label>
            {pestana === 'diferencias' ? (
              <>
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="libro-sire"
                    className="text-sm whitespace-nowrap text-desvaida"
                  >
                    Libro
                  </label>
                  <select
                    id="libro-sire"
                    aria-label="Libro"
                    className={clasesDeControl(undefined)}
                    value={libroFiltro}
                    onChange={(evento) => {
                      setLibroFiltro(
                        evento.target.value as 'todos' | 'rvie' | 'rce',
                      )
                      setLimite(PAGINA)
                    }}
                  >
                    <option value="todos">Todos</option>
                    <option value="rvie">Ventas</option>
                    <option value="rce">Compras</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="tipo-sire"
                    className="text-sm whitespace-nowrap text-desvaida"
                  >
                    Tipo
                  </label>
                  <select
                    id="tipo-sire"
                    aria-label="Tipo de aviso"
                    className={clasesDeControl(undefined)}
                    value={tipoAviso}
                    onChange={(evento) => {
                      setTipoAviso(evento.target.value)
                      setLimite(PAGINA)
                    }}
                  >
                    {TIPOS_DE_AVISO.map((tipo) => (
                      <option key={tipo.id} value={tipo.id}>
                        {tipo.etiqueta}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : null}
            <input
              className={`${clasesDeControl(undefined)} min-w-48 flex-1`}
              aria-label="Buscar"
              placeholder="Buscar"
              spellCheck={false} // pragma: allowlist secret
              value={busqueda}
              onChange={(evento) => {
                setBusqueda(evento.target.value)
                setLimite(PAGINA)
              }}
            />
            {esLibro ? (
              <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2 lg:shrink-0 lg:flex-nowrap">
                <Boton
                  asChild
                  variante="secundario"
                  tamano="compacto"
                  className="has-[:focus-visible]:border-tinta has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-tinta/10"
                >
                  <label
                    className={
                      accionesBloqueadas ? 'pointer-events-none opacity-70' : ''
                    }
                  >
                    {accion === 'importar' ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : null}
                    Subir propuesta
                    <input
                      type="file"
                      accept=".txt,.zip,text/plain,application/zip"
                      className="sr-only"
                      disabled={accionesBloqueadas}
                      onChange={(evento) => {
                        const archivo = evento.target.files?.[0]
                        evento.target.value = ''
                        if (archivo) void importarArchivo(libroActivo, archivo)
                      }}
                    />
                  </label>
                </Boton>
                {pestana === 'ventas' ? (
                  <Boton
                    variante="secundario"
                    tamano="compacto"
                    disabled={accionesBloqueadas || estado.filas.length === 0}
                    aria-busy={accion === 'exportar'}
                    onClick={() => void exportar()}
                  >
                    {accion === 'exportar' ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : null}
                    Exportar ZIP
                  </Boton>
                ) : (
                  <Boton
                    variante="secundario"
                    tamano="compacto"
                    disabled={ocupado}
                    aria-label="Agregar proveedor"
                    title="Agregar proveedor"
                    onClick={() => setProveedor({ ruc: '', razon: '' })}
                  >
                    + Proveedor
                  </Boton>
                )}
                {estado.ticket !== null ? (
                  <Boton
                    variante={estado.pendiente ? 'principal' : 'secundario'}
                    tamano="compacto"
                    disabled={accionesBloqueadas}
                    aria-busy={accion === 'consultar'}
                    onClick={() => void consultar(libroActivo)}
                  >
                    {accion === 'consultar' ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : null}
                    Consultar ticket
                  </Boton>
                ) : null}
                {estado.pendiente ? null : (
                  <Boton
                    variante="principal"
                    tamano="compacto"
                    disabled={accionesBloqueadas}
                    aria-busy={accion === 'pedir'}
                    onClick={() => void pedirASunat(libroActivo)}
                  >
                    {accion === 'pedir' ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : null}
                    Pedir a SUNAT
                  </Boton>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div
        role="tabpanel"
        id={`panel-${pestana}`}
        aria-labelledby={`tab-${pestana}`}
        className="flex flex-col gap-2"
      >
        {pestana === 'credenciales' ? (
          <Credenciales
            ocupado={ocupado && accion === 'credenciales'}
            demostracion={demo}
            onOcupar={(activo) => {
              setOcupado(activo)
              setAccion(activo ? 'credenciales' : null)
            }}
            onGuardadas={() => {
              mostrar({ tono: 'exito', mensaje: 'Credenciales guardadas.' })
            }}
          />
        ) : null}

        {esLibro ? (
          <Libro
            libro={libroActivo}
            estado={estado}
            accion={accion}
            busqueda={busqueda}
            soloDiferencias={soloDiferencias}
            limite={limite}
            periodoValido={periodoValido}
            rechazadas={pestana === 'compras' ? rechazadas : []}
            onFiltrarDiferencias={() => setSoloDiferencias((valor) => !valor)}
            onVerDiferencias={() => {
              setLibroFiltro(libroActivo === 'ventas' ? 'rvie' : 'rce')
              irA('diferencias')
            }}
            onReintentar={() => {
              if (estado.errorOrigen === 'pedir') void pedirASunat(libroActivo)
              else if (estado.errorOrigen === 'consultar')
                void consultar(libroActivo)
              else setRecarga((n) => n + 1)
            }}
            onCredenciales={() => irA('credenciales')}
            onMas={() => setLimite((valor) => valor + PAGINA)}
            onLimpiar={() => {
              setBusqueda('')
              setSoloDiferencias(false) // pragma: allowlist secret
            }}
          />
        ) : null}

        {pestana === 'diferencias' ? (
          <ListaDeDiferencias
            avisos={diferencias}
            cargando={cargandoDiferencias}
            error={errorDiferencias}
            busqueda={busqueda}
            tipo={tipoAviso}
            libro={libroFiltro}
            limite={limite}
            onElegir={(serie, numero) => setBusqueda(`${serie}-${numero}`)}
            onRegistrar={(ruc, razon) => setProveedor({ ruc, razon })}
            onMas={() => setLimite((valor) => valor + PAGINA)}
            onLimpiar={() => {
              setBusqueda('')
              setTipoAviso('todos')
              setLibroFiltro('todos')
            }}
            onReintentar={() => setRecarga((n) => n + 1)}
            onCredenciales={() => irA('credenciales')}
          />
        ) : null}
      </div>

      <Modal
        abierta={proveedor !== null}
        alCambiar={(abierta) => {
          if (!abierta) setProveedor(null)
        }}
        titulo="Agregar proveedor"
        descripcion="Queda en el registro de SuitPay. No se envía a SUNAT."
      >
        {proveedor !== null ? (
          <FormularioProveedor
            key={`${proveedor.ruc}|${proveedor.razon}`}
            rucInicial={proveedor.ruc}
            razonInicial={proveedor.razon}
            ocupado={accion === 'proveedor'}
            onGuardar={guardarProveedor}
          />
        ) : null}
      </Modal>
    </div>
  )
}

function lineaDeLibro(estado: EstadoLibro, accion: Accion | null): string {
  if (accion === 'pedir' || accion === 'consultar') return 'Consultando SUNAT…'
  if (accion === 'importar') return 'Importando la propuesta…'
  if (accion === 'exportar') return 'Armando el ZIP…'
  if (estado.cargando) return 'Cargando…'
  if (estado.pendiente && estado.ticket !== null) {
    const cuando = fechaLima(estado.importadoEn)
    return cuando === ''
      ? `Ticket ${estado.ticket}`
      : `Ticket ${estado.ticket} · pedido ${cuando}`
  }
  if (estado.importadoEn !== null) {
    return `Último cruce ${fechaLima(estado.importadoEn)}`
  }
  return 'Sin cruce en este periodo'
}

function Libro({
  libro,
  estado,
  accion,
  busqueda,
  soloDiferencias,
  limite,
  periodoValido,
  rechazadas,
  onFiltrarDiferencias,
  onVerDiferencias,
  onReintentar,
  onCredenciales,
  onMas,
  onLimpiar,
}: {
  libro: Libro
  estado: EstadoLibro
  accion: Accion | null
  busqueda: string
  soloDiferencias: boolean
  limite: number
  periodoValido: boolean
  rechazadas: readonly { linea: number; motivo: string }[]
  onFiltrarDiferencias: () => void
  onVerDiferencias: () => void
  onReintentar: () => void
  onCredenciales: () => void
  onMas: () => void
  onLimpiar: () => void
}) {
  const filtradas = estado.filas.filter((fila) => {
    const chip = chipDeFila(fila, estado.avisos)
    if (soloDiferencias && chip === null) return false // pragma: allowlist secret
    return coincideBusqueda(busqueda, [
      leer(fila, 'serie'),
      leer(fila, 'numero'),
      `${leer(fila, 'serie')}-${leer(fila, 'numero')}`,
      leer(fila, 'nombreCliente'),
      leer(fila, 'nombreProveedor'),
      leer(fila, 'numeroDocumentoCliente'),
      leer(fila, 'numeroDocumentoProveedor'),
    ])
  })
  const visibles = filtradas.slice(0, limite)
  const nombreColumna = libro === 'ventas' ? 'Cliente' : 'Proveedor'
  const cuentas = contarDiferencias(
    estado.filas.map((fila) => ({
      serie: leer(fila, 'serie'),
      numero: leer(fila, 'numero'),
    })),
    estado.avisos,
  )
  const cargando = estado.cargando || accion !== null
  const mostrarFranja =
    cargando ||
    estado.filas.length > 0 ||
    estado.error !== null ||
    !periodoValido

  return (
    <section
      className="flex flex-col gap-2"
      aria-label={libro === 'ventas' ? 'Ventas' : 'Compras'}
    >
      {mostrarFranja ? (
        <div className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-sm lg:flex-nowrap">
          <p className="text-desvaida" data-testid="resumen-cruce">
            {periodoValido
              ? lineaDeLibro(estado, accion)
              : 'El periodo tiene que ser un mes.'}
          </p>
          <p className="text-desvaida" data-testid="conteo">
            {textoConteo({
              cargando,
              mostrados: visibles.length,
              filtrados: filtradas.length,
              total: estado.filas.length,
            })}
          </p>
          <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-x-3 gap-y-1">
            {cuentas.conChip > 0 ? (
              <button
                type="button"
                aria-pressed={soloDiferencias}
                className={`rounded-full border px-3 py-0.5 font-bold whitespace-nowrap transition-[background-color,border-color,color,box-shadow] duration-rapida ease-salida focus-visible:border-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tinta/10 ${
                  soloDiferencias
                    ? 'border-tinta bg-tinta text-papel'
                    : 'border-borde text-tinta'
                }`}
                onClick={onFiltrarDiferencias}
              >
                {fraseConDiferencias(cuentas.conChip)}
              </button>
            ) : null}
            {cuentas.faltanEnSunat > 0 ? (
              <button
                type="button"
                className="font-bold whitespace-nowrap text-tinta underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tinta/10"
                onClick={onVerDiferencias}
              >
                {fraseFaltanEnSunat(cuentas.faltanEnSunat)}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {estado.error !== null ? (
        <BandaDeError
          mensaje={estado.error}
          onReintentar={onReintentar}
          onCredenciales={
            esDeCredenciales(estado.error) ? onCredenciales : undefined
          }
        />
      ) : null}

      {cargando && estado.filas.length === 0 ? <Esqueleto /> : null}

      {!cargando &&
      estado.filas.length === 0 &&
      estado.error === null &&
      periodoValido ? (
        <EstadoVacio titulo="Sube el archivo de propuesta o pídela a SUNAT." />
      ) : null}

      {visibles.length > 0 ? (
        <ListaDeComprobantes
          filas={visibles}
          avisos={estado.avisos}
          nombreColumna={nombreColumna}
          atenuadas={cargando}
        />
      ) : null}

      {!cargando && estado.filas.length > 0 && filtradas.length === 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p>Ningún comprobante coincide.</p>
          <Boton tamano="compacto" variante="secundario" onClick={onLimpiar}>
            Limpiar filtros
          </Boton>
        </div>
      ) : null}

      {filtradas.length > limite ? (
        <Boton tamano="compacto" variante="secundario" onClick={onMas}>
          Ver más
        </Boton>
      ) : null}

      {rechazadas.length > 0 ? (
        <div className="text-sm">
          <p className="font-bold text-aviso">
            {rechazadas.length} líneas rechazadas
          </p>
          <ul className="mt-1 flex flex-col gap-1">
            {rechazadas.map((linea) => (
              <li key={linea.linea}>
                Línea {linea.linea}:{' '}
                {linea.motivo.replace(/^Línea \d+:\s*/, '')}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}

function ListaDeComprobantes({
  filas,
  avisos,
  nombreColumna,
  atenuadas,
}: {
  filas: readonly Record<string, unknown>[]
  avisos: readonly AvisoDeCruce[]
  nombreColumna: string
  atenuadas: boolean
}) {
  return (
    <div
      className={
        atenuadas
          ? 'opacity-60 transition-opacity duration-rapida ease-salida'
          : ''
      }
    >
      <div className="lg:hidden">
        <ul className="flex flex-col" aria-label="Comprobantes de la propuesta">
          {filas.map((fila) => {
            const serie = leer(fila, 'serie')
            const numero = leer(fila, 'numero')
            const nombre =
              leer(fila, 'nombreCliente') || leer(fila, 'nombreProveedor')
            const chip = chipDeFila(fila, avisos)
            return (
              <li
                key={`${serie}-${numero}`}
                className="fila-entrada grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-b border-borde px-1 py-1.5 text-sm"
              >
                <span className="font-bold tabular-nums">
                  {serie}-{numero}
                </span>
                <span className="text-right tabular-nums">
                  {solesEnPantalla(totalDe(fila))}
                </span>
                <span className="min-w-0 truncate" title={nombre}>
                  {nombre}
                </span>
                <span className="justify-self-end">
                  {chip !== null ? (
                    <Chip texto={chip.texto} rojo={chip.rojo} />
                  ) : null}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
      <div
        className={`hidden lg:grid ${COLUMNAS_LIBRO} gap-x-3`}
        role="table"
        aria-label="Comprobantes de la propuesta"
      >
        <div
          role="row"
          className="col-span-full grid grid-cols-subgrid px-1 py-1 text-sm text-desvaida"
        >
          <span role="columnheader">Comprobante</span>
          <span role="columnheader">{nombreColumna}</span>
          <span role="columnheader">Fecha</span>
          <span role="columnheader" className="text-right">
            Total
          </span>
          <span role="columnheader" className="text-right">
            Estado
          </span>
        </div>
        <div role="rowgroup" className="contents">
          {filas.map((fila) => {
            const serie = leer(fila, 'serie')
            const numero = leer(fila, 'numero')
            const nombre =
              leer(fila, 'nombreCliente') || leer(fila, 'nombreProveedor')
            const chip = chipDeFila(fila, avisos)
            return (
              <div
                key={`${serie}-${numero}`}
                role="row"
                className="fila-entrada col-span-full grid grid-cols-subgrid items-center border-b border-borde px-1 py-1.5 text-sm"
              >
                <span role="cell" className="font-bold tabular-nums">
                  {serie}-{numero}
                </span>
                <span role="cell" className="min-w-0 truncate" title={nombre}>
                  {nombre}
                </span>
                <span role="cell" className="truncate">
                  {leer(fila, 'fechaEmision')}
                </span>
                <span role="cell" className="text-right tabular-nums">
                  {solesEnPantalla(totalDe(fila))}
                </span>
                <span role="cell" className="justify-self-end">
                  {chip !== null ? (
                    <Chip texto={chip.texto} rojo={chip.rojo} />
                  ) : null}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function ListaDeDiferencias({
  avisos,
  cargando,
  error,
  busqueda,
  tipo,
  libro,
  limite,
  onElegir,
  onRegistrar,
  onMas,
  onLimpiar,
  onReintentar,
  onCredenciales,
}: {
  avisos: readonly AvisoDeCruce[]
  cargando: boolean
  error: string | null
  busqueda: string
  tipo: string
  libro: 'todos' | 'rvie' | 'rce'
  limite: number
  onElegir: (serie: string, numero: string) => void
  onRegistrar: (ruc: string, razon: string) => void
  onMas: () => void
  onLimpiar: () => void
  onReintentar: () => void
  onCredenciales: () => void
}) {
  const filtrados = avisos.filter((aviso) => {
    if (libro !== 'todos' && aviso.libro !== libro) return false // pragma: allowlist secret
    if (!coincideTipo(aviso, tipo)) return false // pragma: allowlist secret
    return coincideBusqueda(busqueda, [
      aviso.serie,
      aviso.numero,
      `${aviso.serie}-${aviso.numero}`,
      aviso.documento,
      aviso.nombreTercero,
      aviso.sunat,
      aviso.suitpay,
      ETIQUETA_AVISO[aviso.codigo],
    ])
  })
  const visibles = filtrados.slice(0, limite)
  const vacioLimpio = !cargando && avisos.length === 0 && error === null
  return (
    <section className="flex flex-col gap-2" aria-label="Diferencias del cruce">
      {vacioLimpio ? null : (
        <p className="min-h-6 text-sm text-desvaida" data-testid="conteo">
          {cargando && avisos.length === 0
            ? '—'
            : filtrados.length !== avisos.length
              ? `${filtrados.length} de ${avisos.length} diferencias`
              : fraseDeLaPestana(avisos)}
        </p>
      )}
      {error !== null ? (
        <BandaDeError
          mensaje={error}
          onReintentar={onReintentar}
          onCredenciales={esDeCredenciales(error) ? onCredenciales : undefined}
        />
      ) : null}
      {cargando && avisos.length === 0 ? <Esqueleto /> : null}
      {vacioLimpio ? (
        <EstadoVacio titulo="Sin diferencias en este periodo." />
      ) : null}
      {visibles.length > 0 ? (
        <>
          <ul className="flex flex-col lg:hidden" aria-label="Diferencias">
            {visibles.map((aviso) => (
              <TarjetaDeDiferencia
                key={`${aviso.libro}-${aviso.codigo}-${aviso.serie}-${aviso.numero}`}
                aviso={aviso}
                onElegir={onElegir}
                onRegistrar={onRegistrar}
              />
            ))}
          </ul>
          <div
            className="hidden lg:grid lg:grid-cols-[7rem_11rem_8rem_minmax(0,1fr)_minmax(0,2fr)] lg:gap-x-3"
            role="table"
            aria-label="Diferencias"
          >
            <div
              role="row"
              className="col-span-full grid grid-cols-subgrid px-1 text-sm text-desvaida"
            >
              <span role="columnheader">Comprobante</span>
              <span role="columnheader">Tipo</span>
              <span role="columnheader" className="text-right">
                SUNAT
              </span>
              <span role="columnheader">SuitPay</span>
              <span role="columnheader" className="text-right">
                Diferencia
              </span>
            </div>
            <div role="rowgroup" className="contents">
              {visibles.map((aviso) => {
                const rojo = CODIGOS_ROJOS.has(aviso.codigo)
                return (
                  <div
                    key={`${aviso.libro}-${aviso.codigo}-${aviso.serie}-${aviso.numero}`}
                    role="row"
                    className="fila-entrada col-span-full grid grid-cols-subgrid items-baseline border-b border-borde px-1 py-1.5 text-sm"
                  >
                    <span role="cell">
                      <button
                        type="button"
                        className="text-left font-bold tabular-nums text-tinta underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tinta/10"
                        onClick={() => onElegir(aviso.serie, aviso.numero)}
                      >
                        {aviso.serie}-{aviso.numero}
                      </button>
                    </span>
                    <span role="cell">
                      <Chip texto={ETIQUETA_AVISO[aviso.codigo]} rojo={rojo} />
                      {aviso.cuenta > 1 ? (
                        <span className="ml-1 text-desvaida">
                          {aviso.cuenta}
                        </span>
                      ) : null}
                    </span>
                    <span
                      role="cell"
                      className={`text-right tabular-nums ${rojo ? 'text-aviso' : 'text-tinta'}`}
                    >
                      {aviso.sunat}
                    </span>
                    {aviso.codigo === 'solo_sunat' ||
                    aviso.codigo === 'solo_suitpay' ? (
                      <span
                        role="cell"
                        className="col-span-2 min-w-0 text-left"
                      >
                        {textoSinComprobante(aviso)}
                      </span>
                    ) : (
                      <>
                        <span
                          role="cell"
                          className="min-w-0 truncate text-tinta"
                          title={aviso.suitpay}
                        >
                          {aviso.suitpay}
                        </span>
                        <span
                          role="cell"
                          className={`min-w-0 text-right tabular-nums ${rojo ? 'text-aviso' : 'text-tinta'}`}
                        >
                          {textoDeDiferencia(aviso)}
                        </span>
                      </>
                    )}
                    {aviso.documento !== '' ? (
                      <button
                        type="button"
                        className="col-span-full justify-self-start font-bold text-tinta underline-offset-2 hover:underline"
                        onClick={() =>
                          onRegistrar(aviso.documento, aviso.nombreTercero)
                        }
                      >
                        Registrar
                      </button>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </div>
        </>
      ) : null}
      {!cargando && avisos.length > 0 && filtrados.length === 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p>Ninguna diferencia coincide con el filtro.</p>
          <Boton tamano="compacto" variante="secundario" onClick={onLimpiar}>
            Limpiar filtros
          </Boton>
        </div>
      ) : null}
      {filtrados.length > limite ? (
        <Boton tamano="compacto" variante="secundario" onClick={onMas}>
          Ver más
        </Boton>
      ) : null}
    </section>
  )
}

function textoDeDiferencia(aviso: AvisoDeCruce): string {
  if (aviso.diferencia !== '') return aviso.diferencia
  if (aviso.sunat === '') return aviso.texto
  return ''
}

function textoSinComprobante(aviso: AvisoDeCruce): string {
  const prefijo = `${aviso.serie}-${aviso.numero} `
  if (aviso.texto.startsWith(prefijo)) return aviso.texto.slice(prefijo.length)
  return aviso.texto
}

function TarjetaDeDiferencia({
  aviso,
  onElegir,
  onRegistrar,
}: {
  aviso: AvisoDeCruce
  onElegir: (serie: string, numero: string) => void
  onRegistrar: (ruc: string, razon: string) => void
}) {
  const rojo = CODIGOS_ROJOS.has(aviso.codigo)
  const sola = aviso.codigo === 'solo_sunat' || aviso.codigo === 'solo_suitpay'
  return (
    <li className="fila-entrada flex flex-col gap-1 border-b border-borde px-1 py-1.5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="text-left font-bold tabular-nums text-tinta underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tinta/10"
          onClick={() => onElegir(aviso.serie, aviso.numero)}
        >
          {aviso.serie}-{aviso.numero}
        </button>
        <Chip texto={ETIQUETA_AVISO[aviso.codigo]} rojo={rojo} />
      </div>
      {sola ? (
        <p className="text-xs text-desvaida">{textoSinComprobante(aviso)}</p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <Cifra etiqueta="SUNAT" valor={aviso.sunat} rojo={rojo} />
          <Cifra etiqueta="SuitPay" valor={aviso.suitpay} />
          <Cifra etiqueta="Dif." valor={textoDeDiferencia(aviso)} rojo={rojo} />
        </div>
      )}
      {aviso.documento !== '' ? (
        <button
          type="button"
          className="justify-self-start font-bold text-tinta underline-offset-2 hover:underline"
          onClick={() => onRegistrar(aviso.documento, aviso.nombreTercero)}
        >
          Registrar
        </button>
      ) : null}
    </li>
  )
}

function Cifra({
  etiqueta,
  valor,
  rojo,
}: {
  etiqueta: string
  valor: string
  rojo?: boolean
}) {
  return (
    <p className="min-w-0">
      <span className="block text-xs text-desvaida">{etiqueta}</span>
      <span className={`tabular-nums ${rojo ? 'text-aviso' : 'text-tinta'}`}>
        {valor}
      </span>
    </p>
  )
}

function Chip({ texto, rojo }: { texto: string; rojo: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap font-bold ${rojo ? 'text-aviso' : 'text-tinta'}`}
    >
      <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
      {texto}
    </span>
  )
}

function Esqueleto() {
  return (
    <ul
      aria-busy="true" // pragma: allowlist secret
      aria-label="Cargando comprobantes"
      className="flex flex-col gap-2"
    >
      {Array.from({ length: 5 }, (_, indice) => (
        <li
          key={indice}
          className="h-9 animate-pulse rounded-full bg-borde/70 motion-reduce:animate-none"
        />
      ))}
    </ul>
  )
}

function BandaDeError({
  mensaje,
  onReintentar,
  onCredenciales,
}: {
  mensaje: string
  onReintentar: () => void
  onCredenciales?: () => void
}) {
  const vista = presentacionDeError(mensaje)
  return (
    <div
      role="alert"
      className="fila-entrada flex w-full flex-wrap items-center gap-2 rounded-2xl border border-aviso px-4 py-2 text-sm text-aviso"
    >
      <div className="min-w-0 flex-1">
        <p>{vista.corto}</p>
        {vista.detalle !== null ? (
          <details className="mt-1">
            <summary className="cursor-pointer text-xs">Detalle</summary>
            <p className="mt-1 text-xs">{vista.detalle}</p>
          </details>
        ) : null}
      </div>
      {onCredenciales !== undefined ? (
        <Boton tamano="compacto" variante="principal" onClick={onCredenciales}>
          Revisar credenciales SOL
        </Boton>
      ) : (
        <Boton tamano="compacto" variante="secundario" onClick={onReintentar}>
          Reintentar
        </Boton>
      )}
    </div>
  )
}

function Credenciales({
  ocupado,
  demostracion = false, // pragma: allowlist secret
  onOcupar,
  onGuardadas,
}: {
  ocupado: boolean
  demostracion?: boolean
  onOcupar: (activo: boolean) => void
  onGuardadas: () => void
}) {
  const [vista, setVista] = useState<VistaDeCredenciales | null>(
    demostracion ? sesionDemoSire().credenciales() : null,
  )
  const [lectura, setLectura] = useState<'cargando' | 'lista' | 'fallo'>(
    demostracion ? 'lista' : 'cargando',
  )
  const [errorLectura, setErrorLectura] = useState<string | null>(null)
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null)
  const [usuarioSol, setUsuarioSol] = useState('')
  const [claveSol, setClaveSol] = useState('')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [errores, setErrores] = useState<ErroresDeCredencial>({})
  const [confirmar, setConfirmar] = useState(false) // pragma: allowlist secret
  const [intento, setIntento] = useState(0)
  const [probando, setProbando] = useState(false) // pragma: allowlist secret
  const [resultadoConexion, setResultadoConexion] = useState<string | null>(
    null,
  )
  const estado = useRef<HTMLParagraphElement>(null)
  const usuarioRef = useRef<HTMLInputElement>(null)
  const claveRef = useRef<HTMLInputElement>(null)
  const clientIdRef = useRef<HTMLInputElement>(null)
  const secretoRef = useRef<HTMLInputElement>(null)
  const idUsuario = useId()
  const idClave = useId()
  const idClient = useId()
  const idSecreto = useId()

  useEffect(() => {
    if (demostracion) {
      setVista(sesionDemoSire().credenciales())
      setLectura('lista')
      setErrorLectura(null)
      return
    }
    let vigente = true // pragma: allowlist secret
    setLectura('cargando')
    setErrorLectura(null)
    void verCredencialesSireFn()
      .then((respuesta) => {
        if (!vigente) return
        if (respuesta.ok && respuesta.valor) {
          setVista(respuesta.valor)
          setLectura('lista')
          return
        }
        setLectura('fallo')
        setErrorLectura(
          respuesta.error?.mensaje ?? 'No se pudieron leer las credenciales.',
        )
      })
      .catch(() => {
        if (!vigente) return
        setLectura('fallo')
        setErrorLectura('No se pudieron leer las credenciales.')
      })
    return () => {
      vigente = false // pragma: allowlist secret
    }
  }, [intento, demostracion])

  function validar(): ErroresDeCredencial {
    const siguientes: ErroresDeCredencial = {}
    if (usuarioSol.trim() === '') siguientes.usuario = 'Falta el usuario SOL.'
    if (claveSol.trim() === '') siguientes.clave = 'Falta la Clave SOL.'
    if (clientId.trim().length < 8) {
      siguientes.clientId =
        'El client ID tiene que tener al menos 8 caracteres.'
    }
    if (clientSecret.trim().length < 8) {
      siguientes.clientSecret =
        'El client secret tiene que tener al menos 8 caracteres.'
    }
    return siguientes
  }

  function enfocar(siguientes: ErroresDeCredencial) {
    if (siguientes.usuario !== undefined) usuarioRef.current?.focus()
    else if (siguientes.clave !== undefined) claveRef.current?.focus()
    else if (siguientes.clientId !== undefined) clientIdRef.current?.focus()
    else secretoRef.current?.focus()
  }

  async function guardar(datos: DatosDeCredencial) {
    setConfirmar(false) // pragma: allowlist secret
    estado.current?.focus()
    onOcupar(true) // pragma: allowlist secret
    setErrorGuardado(null)
    try {
      if (demostracion) {
        setVista(sesionDemoSire().credenciales())
        setLectura('lista')
        setUsuarioSol('')
        setClaveSol('')
        setClientId('')
        setClientSecret('')
        setErrores({})
        onGuardadas()
        return
      }
      const respuesta = await guardarCredencialesSireFn({ data: datos })
      if (!respuesta.ok || respuesta.valor === undefined) {
        setErrorGuardado(
          respuesta.error?.mensaje ??
            'No se pudieron guardar las credenciales.',
        )
        return
      }
      setVista(respuesta.valor)
      setLectura('lista')
      setUsuarioSol('')
      setClaveSol('')
      setClientId('')
      setClientSecret('')
      setErrores({})
      onGuardadas()
      estado.current?.focus()
    } catch {
      setErrorGuardado('No se pudieron guardar las credenciales.')
    } finally {
      onOcupar(false) // pragma: allowlist secret
    }
  }

  function intentar(evento: FormEvent) {
    evento.preventDefault()
    const siguientes = validar()
    setErrores(siguientes)
    if (Object.keys(siguientes).length > 0) {
      enfocar(siguientes)
      return
    }
    const datos = { usuarioSol, claveSol, clientId, clientSecret }
    if (vista?.configurada) {
      setConfirmar(true) // pragma: allowlist secret
      return
    }
    void guardar(datos)
  }

  async function probar(): Promise<void> {
    if (demostracion) {
      setResultadoConexion('La demostración no consulta SUNAT.')
      return
    }
    setProbando(true)
    setResultadoConexion(null)
    try {
      const respuesta = await probarConexionSireFn()
      if (!respuesta.ok || respuesta.valor?.conectado !== true) {
        setResultadoConexion(
          respuesta.error?.mensaje ?? 'No se pudo probar la conexión.',
        )
        return
      }
      setResultadoConexion('SUNAT aceptó la conexión.')
    } catch {
      setResultadoConexion('No se pudo probar la conexión.')
    } finally {
      setProbando(false) // pragma: allowlist secret
    }
  }

  const formularioBloqueado = lectura !== 'lista' || ocupado || probando
  const cuando = fechaLima(vista?.actualizadaEn ?? null)

  return (
    <section
      className="mx-auto flex w-full max-w-xl flex-col gap-3"
      aria-label="Credenciales SOL"
    >
      {errorLectura !== null ? (
        <BandaDeError
          mensaje={errorLectura}
          onReintentar={() => setIntento((n) => n + 1)}
        />
      ) : null}
      {errorGuardado !== null ? (
        <BandaDeError
          mensaje={errorGuardado}
          onReintentar={() => {
            const siguientes = validar()
            if (Object.keys(siguientes).length > 0) {
              setErrores(siguientes)
              return
            }
            void guardar({ usuarioSol, claveSol, clientId, clientSecret })
          }}
        />
      ) : null}
      <div
        data-testid="superficie-credenciales"
        className="flex flex-col gap-4 rounded-3xl border border-borde bg-papel p-6"
      >
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-tinta">
            {vista === null ? '' : `${vista.razonSocial} · RUC ${vista.ruc}`}
          </p>
          {lectura === 'fallo' ? null : (
            <p
              ref={estado}
              tabIndex={-1}
              className="inline-flex items-center gap-1 rounded-full border border-borde px-3 py-0.5 text-sm font-bold text-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tinta/10"
              data-testid="estado-credenciales"
            >
              {lectura === 'cargando' ? (
                'Leyendo…'
              ) : vista?.configurada ? (
                <>
                  <BadgeCheck className="size-3.5" aria-hidden />
                  {cuando === ''
                    ? 'Configurada'
                    : `Configurada · actualizada el ${cuando}`}
                </>
              ) : (
                'Sin credenciales'
              )}
            </p>
          )}
        </div>
        <p className="text-sm text-desvaida">
          En SOL, la URI es «MIGE RCE y RVIE - SIRE» y el alcance es Desktop.
        </p>
        <form className="grid gap-3" onSubmit={intentar}>
          <fieldset
            disabled={formularioBloqueado}
            className="grid gap-3 disabled:opacity-70"
          >
            <CampoCredencial
              id={idUsuario}
              etiqueta="Usuario SOL"
              error={errores.usuario}
            >
              <input
                id={idUsuario}
                ref={usuarioRef}
                className={clasesDeControl(errores.usuario)}
                autoComplete="off"
                spellCheck={false} // pragma: allowlist secret
                aria-invalid={errores.usuario !== undefined}
                aria-describedby={
                  errores.usuario !== undefined
                    ? `${idUsuario}-error`
                    : undefined
                }
                value={usuarioSol}
                onChange={(evento) => setUsuarioSol(evento.target.value)}
              />
            </CampoCredencial>
            <CampoCredencial
              id={idClave}
              etiqueta="Clave SOL"
              error={errores.clave}
            >
              <input
                id={idClave}
                ref={claveRef}
                type="password"
                className={clasesDeControl(errores.clave)}
                autoComplete="new-password"
                aria-invalid={errores.clave !== undefined}
                aria-describedby={
                  errores.clave !== undefined ? `${idClave}-error` : undefined
                }
                value={claveSol}
                onChange={(evento) => setClaveSol(evento.target.value)}
              />
            </CampoCredencial>
            <CampoCredencial
              id={idClient}
              etiqueta="Client ID"
              error={errores.clientId}
            >
              <input
                id={idClient}
                ref={clientIdRef}
                className={clasesDeControl(errores.clientId)}
                autoComplete="off"
                spellCheck={false} // pragma: allowlist secret
                aria-invalid={errores.clientId !== undefined}
                aria-describedby={
                  errores.clientId !== undefined
                    ? `${idClient}-error`
                    : undefined
                }
                value={clientId}
                onChange={(evento) => setClientId(evento.target.value)}
              />
            </CampoCredencial>
            <CampoCredencial
              id={idSecreto}
              etiqueta="Client secret"
              error={errores.clientSecret}
            >
              <input
                id={idSecreto}
                ref={secretoRef}
                type="password"
                className={clasesDeControl(errores.clientSecret)}
                autoComplete="new-password"
                aria-invalid={errores.clientSecret !== undefined}
                aria-describedby={
                  errores.clientSecret !== undefined
                    ? `${idSecreto}-error`
                    : undefined
                }
                value={clientSecret}
                onChange={(evento) => setClientSecret(evento.target.value)}
              />
            </CampoCredencial>
          </fieldset>
          <Boton
            type="submit"
            variante="principal"
            tamano="compacto"
            className="justify-self-start"
            disabled={formularioBloqueado}
            aria-busy={ocupado}
          >
            {ocupado ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            {ocupado
              ? 'Guardando…'
              : vista?.configurada
                ? 'Reemplazar'
                : 'Guardar'}
          </Boton>
          <Boton
            type="button"
            variante="secundario"
            tamano="compacto"
            className="justify-self-start"
            disabled={formularioBloqueado || vista?.configurada !== true}
            aria-busy={probando || undefined}
            onClick={() => void probar()}
          >
            {probando ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            {probando ? 'Probando…' : 'Probar conexión'}
          </Boton>
          <p className="text-sm text-desvaida">
            Prueba el token guardado contra SUNAT. No muestra la clave ni el
            token.
          </p>
          <div
            className="grid transition-[grid-template-rows] duration-media ease-salida motion-reduce:transition-none"
            style={{
              gridTemplateRows: resultadoConexion === null ? '0fr' : '1fr',
            }}
          >
            <div className="min-h-0 overflow-hidden">
              {resultadoConexion !== null ? (
                <p
                  role="status"
                  data-testid="resultado-conexion"
                  className={
                    resultadoConexion === 'SUNAT aceptó la conexión.'
                      ? 'pt-1 text-sm text-tinta'
                      : 'pt-1 text-sm text-aviso'
                  }
                >
                  {resultadoConexion}
                </p>
              ) : null}
            </div>
          </div>
        </form>
      </div>
      <Modal
        abierta={confirmar}
        alCambiar={setConfirmar}
        titulo="Reemplazar credenciales"
        descripcion={
          cuando === ''
            ? 'Se reemplazarán las credenciales guardadas.'
            : `Se reemplazarán las credenciales guardadas el ${cuando}`
        }
        pie={
          <>
            <Boton
              variante="secundario"
              tamano="compacto"
              onClick={() => setConfirmar(false)} // pragma: allowlist secret
            >
              Cancelar
            </Boton>
            <Boton
              variante="principal"
              tamano="compacto"
              onClick={() =>
                void guardar({ usuarioSol, claveSol, clientId, clientSecret })
              }
            >
              Reemplazar
            </Boton>
          </>
        }
      >
        <p className="text-sm">
          El valor anterior deja de usarse. No se vuelve a mostrar.
        </p>
      </Modal>
    </section>
  )
}

function CampoCredencial({
  id,
  etiqueta,
  error,
  children,
}: {
  id: string
  etiqueta: string
  error?: string
  children: ReactNode
}) {
  return (
    <label htmlFor={id} className="grid gap-1 text-sm text-tinta">
      {etiqueta}
      {children}
      {error !== undefined ? (
        <span id={`${id}-error`} className="text-aviso">
          {error}
        </span>
      ) : null}
    </label>
  )
}

function FormularioProveedor({
  rucInicial,
  razonInicial,
  ocupado,
  onGuardar,
}: {
  rucInicial: string
  razonInicial: string
  ocupado: boolean
  onGuardar: (datos: {
    numeroDocumento: string
    razonSocial: string
    tipoDocumento: '0' | '1' | '4' | '6' | '7'
  }) => Promise<string | null>
}) {
  const [ruc, setRuc] = useState(rucInicial)
  const [razon, setRazon] = useState(razonInicial)
  const [error, setError] = useState<string | null>(null)
  return (
    <form
      className="grid gap-3"
      onSubmit={(evento) => {
        evento.preventDefault()
        if (!/^\d{11}$/.test(ruc.trim())) {
          setError('El RUC tiene 11 dígitos.')
          return
        }
        if (razon.trim() === '') {
          setError('Falta la razón social.')
          return
        }
        setError(null)
        void onGuardar({
          numeroDocumento: ruc.trim(),
          razonSocial: razon.trim(),
          tipoDocumento: '6',
        }).then((mensaje) => {
          if (mensaje !== null) setError(mensaje)
        })
      }}
    >
      <label className="grid gap-1 text-sm" htmlFor="ruc-proveedor">
        RUC
        <input
          id="ruc-proveedor"
          className={clasesDeControl(undefined)}
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false} // pragma: allowlist secret
          value={ruc}
          onChange={(evento) => setRuc(evento.target.value)}
        />
      </label>
      <label className="grid gap-1 text-sm" htmlFor="razon-proveedor">
        Razón social
        <input
          id="razon-proveedor"
          className={clasesDeControl(undefined)}
          spellCheck={false} // pragma: allowlist secret
          value={razon}
          onChange={(evento) => setRazon(evento.target.value)}
        />
      </label>
      {error !== null ? (
        <p role="alert" className="text-sm text-aviso">
          {error}
        </p>
      ) : null}
      <Boton
        type="submit"
        variante="principal"
        tamano="compacto"
        className="justify-self-start"
        aria-busy={ocupado}
        disabled={ocupado}
      >
        {ocupado ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : null}
        Guardar proveedor
      </Boton>
    </form>
  )
}
