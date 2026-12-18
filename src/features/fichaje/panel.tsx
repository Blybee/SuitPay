import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { diaEnLima, ZONA_HORARIA } from '../../domain/anulacion/ventana.ts'
import { semanaLaboralEnLima } from '../../domain/lista/semana.ts'
import { ETIQUETA_DE_LOCAL, LOCALES } from '../../domain/locales/mapa.ts'
import type { Local } from '../../domain/locales/mapa.ts'
import {
  armarMes,
  cantidadDeDias,
  DIAS_LABORALES,
  ENCABEZADO_CSV_FICHAJE,
  esDomingoEnLima,
  filtrarFichajesPorSucursal,
  gruposDesdeHorario,
  HORA_DE_ENTRADA_TEXTO,
  inicialesDe,
  isoDeDia,
  lineaDeCsvFichaje,
  minutosDeHora,
  minutosDelDiaEnLima,
  REGLAS_POR_SUCURSAL,
  sumarTotales,
  textoDeCorte,
  textoDeMinutos,
  totalesDeCeldas,
} from '../../domain/fichaje/reglas.ts'
import type {
  ClaseDeCelda,
  EstadoDeMarca,
  FiltroDeSucursal,
  HorarioSemanal,
} from '../../domain/fichaje/reglas.ts'
import {
  aprobarFichajesFn,
  editarMarcaFn,
  eliminarHistorialFn,
  eliminarMarcaFn,
  fijarHorarioEntradaFn,
  quitarDelEquipoFn,
  rechazarFichajeFn,
  registrarManualFn,
} from './fichaje.funciones.ts'
import type { RespuestaDeFichaje } from './fichaje.funciones.ts'
import {
  usarColaFichaje,
  usarMesFichaje,
  usarRosterFichaje,
  usarUltimoFichaje,
} from './leer.ts'
import type { MarcaAprobada } from './leer.ts'
import './fichaje.css'

type Vista = 'aprobaciones' | 'manual' | 'historico'

const VISTAS: readonly {
  id: Vista
  indice: number
  numero: string
  etiqueta: string
}[] = [
  { id: 'aprobaciones', indice: 0, numero: '01', etiqueta: 'Aprobaciones' },
  { id: 'manual', indice: 1, numero: '02', etiqueta: 'Registro manual' },
  { id: 'historico', indice: 2, numero: '03', etiqueta: 'Histórico' },
]

const ESTADOS: readonly { id: EstadoDeMarca; etiqueta: string }[] = [
  { id: 'presente', etiqueta: 'Presente' },
  { id: 'tardanza', etiqueta: 'Tardanza' },
  { id: 'falta', etiqueta: 'Falta' },
  { id: 'justificado', etiqueta: 'Justificado' },
]

const ETIQUETA_DE_ESTADO: Record<EstadoDeMarca, string> = {
  presente: 'Presente',
  tardanza: 'Tardanza',
  falta: 'Falta',
  justificado: 'Justificado',
}

function horaCorta(instante: Date): string {
  const minutos = minutosDelDiaEnLima(instante)
  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  return `${String(horas).padStart(2, '0')}:${String(resto).padStart(2, '0')}`
}

function etiquetaMes(anio: number, mes: number): string {
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: ZONA_HORARIA,
    month: 'long',
    year: 'numeric',
  })
    .format(new Date(`${isoDeDia(anio, mes, 1)}T12:00:00-05:00`))
    .toUpperCase()
}

function mesCorto(anio: number, mes: number): string {
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: ZONA_HORARIA,
    month: 'short',
  })
    .format(new Date(`${isoDeDia(anio, mes, 1)}T12:00:00-05:00`))
    .replace('.', '')
    .toUpperCase()
}

function desplazar(
  anio: number,
  mes: number,
  delta: number,
): { anio: number; mes: number } {
  const fecha = new Date(Date.UTC(anio, mes - 1 + delta, 1))
  return { anio: fecha.getUTCFullYear(), mes: fecha.getUTCMonth() + 1 }
}

function folioDe(numero: number): string {
  return String(numero).padStart(5, '0')
}

function mensajeDe(respuesta: RespuestaDeFichaje): string {
  const nombrado = respuesta.error?.detalle?.['mensaje']
  if (typeof nombrado === 'string' && nombrado.length > 0) return nombrado
  return respuesta.error?.mensaje ?? 'No se pudo completar. Inténtalo de nuevo.'
}

function partirHoy(iso: string): { anio: number; mes: number; dia: number } {
  const [anio, mes, dia] = iso.split('-').map(Number)
  return { anio: anio ?? 2026, mes: mes ?? 1, dia: dia ?? 1 }
}

interface RegistroDeDia {
  readonly id: string
  readonly hora: string | null
  readonly horaSalida: string | null
}

function claseContable(clase: string): ClaseDeCelda {
  if (
    clase === 'domingo' ||
    clase === 'proximo' ||
    clase === 'presente' ||
    clase === 'tardanza' ||
    clase === 'falta' ||
    clase === 'justificado'
  ) {
    return clase
  }
  return 'proximo'
}

function textoDeMarca(marca: MarcaAprobada | null): string {
  if (marca === null) return 'sin fichar'
  if (marca.horaEntrada === null && marca.horaSalida === null) {
    return marca.estadoDia === null
      ? 'sin hora'
      : ETIQUETA_DE_ESTADO[marca.estadoDia]
  }
  const entrada =
    marca.horaEntrada === null ? '—' : horaCorta(marca.horaEntrada)
  const salida = marca.horaSalida === null ? '—' : horaCorta(marca.horaSalida)
  return `E ${entrada} · S ${salida}`
}

interface FilaDelMes {
  readonly nombre: string
  readonly nombreClave: string
  readonly celdas: readonly { dia: number; clase: string }[]
  readonly registros: Readonly<Record<number, RegistroDeDia>>
  readonly totales: ReturnType<typeof totalesDeCeldas>
}

function filasDelMes(
  marcas: readonly MarcaAprobada[],
  anio: number,
  mes: number,
  hoy: string,
): FilaDelMes[] {
  const porClave = new Map<
    string,
    {
      nombre: string
      marcas: Record<number, EstadoDeMarca>
      registros: Record<number, RegistroDeDia>
    }
  >()
  const ordenadas = [...marcas].sort((una, otra) => {
    const minutos = (marca: MarcaAprobada) =>
      (marca.horaEntrada ?? marca.horaSalida)?.getTime() ?? 0
    return minutos(una) - minutos(otra)
  })
  for (const marca of ordenadas) {
    const dia = Number(marca.diaLima.slice(8, 10))
    const actual = porClave.get(marca.nombreClave) ?? {
      nombre: marca.nombre,
      marcas: {},
      registros: {},
    }
    actual.nombre = marca.nombre
    if (marca.estadoDia !== null) actual.marcas[dia] = marca.estadoDia
    actual.registros[dia] = {
      id: marca.id,
      hora: marca.horaEntrada === null ? null : horaCorta(marca.horaEntrada),
      horaSalida:
        marca.horaSalida === null ? null : horaCorta(marca.horaSalida),
    }
    porClave.set(marca.nombreClave, actual)
  }
  return [...porClave.entries()]
    .map(([nombreClave, persona]) => {
      const celdas = armarMes({ anio, mes, hoy, marcas: persona.marcas }).map(
        (celda) => {
          const registro = persona.registros[celda.dia]
          const soloSalida =
            registro !== undefined &&
            registro.horaSalida !== null &&
            persona.marcas[celda.dia] === undefined &&
            celda.clase !== 'domingo'
          return soloSalida ? { ...celda, clase: 'salida' } : celda
        },
      )
      return {
        nombre: persona.nombre,
        nombreClave,
        celdas,
        registros: persona.registros,
        totales: totalesDeCeldas(
          celdas.map((celda) => ({
            dia: celda.dia,
            clase: claseContable(celda.clase),
          })),
        ),
      }
    })
    .sort((una, otra) => una.nombre.localeCompare(otra.nombre, 'es'))
}

function columnaLunes(iso: string): number {
  const nombre = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA_HORARIA,
    weekday: 'short',
  }).format(new Date(`${iso}T12:00:00-05:00`))
  const orden: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  }
  return orden[nombre] ?? 0
}

function claseVisual(clase: string): string {
  if (clase === 'domingo') return 'x'
  if (clase === 'proximo') return 'n'
  if (clase === 'presente') return 'p'
  if (clase === 'tardanza') return 't'
  if (clase === 'falta') return 'f'
  if (clase === 'justificado') return 'j'
  if (clase === 'salida') return 's'
  return 'n'
}

function SelectorDeVista({
  vista,
  pendientes,
  onElegir,
}: {
  readonly vista: Vista
  readonly pendientes: number
  readonly onElegir: (vista: Vista) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)
  const listaRef = useRef<HTMLDivElement>(null)
  const listaId = useId()
  const actual = VISTAS.find((cada) => cada.id === vista) ?? VISTAS[0]

  function etiqueta(cada: (typeof VISTAS)[number]): string {
    if (cada.id === 'aprobaciones') return `${cada.etiqueta} (${pendientes})`
    return cada.etiqueta
  }

  function elegir(id: Vista): void {
    onElegir(id)
    listaRef.current?.hidePopover()
  }

  return (
    <div className="vista-movil">
      <button
        type="button"
        className="vista-disparador"
        popoverTarget={listaId}
        popoverTargetAction="toggle"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-controls={listaId}
        onClick={(evento) => {
          // El click de teclado reabriría el popover después de elegir.
          if (evento.detail === 0) evento.preventDefault()
        }}
        onKeyDown={(evento) => {
          const abiertoAhora =
            listaRef.current?.matches(':popover-open') === true
          if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
            evento.preventDefault()
            if (!abiertoAhora) {
              setActivo(
                Math.max(
                  0,
                  VISTAS.findIndex((cada) => cada.id === vista),
                ),
              )
              listaRef.current?.showPopover()
              return
            }
            setActivo((indiceActual) => {
              const paso = evento.key === 'ArrowDown' ? 1 : -1
              return (indiceActual + paso + VISTAS.length) % VISTAS.length
            })
          } else if (evento.key === 'Enter' && abiertoAhora) {
            evento.preventDefault()
            const elegido = VISTAS[activo]
            if (elegido !== undefined) elegir(elegido.id)
          }
        }}
      >
        <span>{actual === undefined ? 'Vista' : etiqueta(actual)}</span>
        <span
          className={abierto ? 'vista-chevron abierto' : 'vista-chevron'}
          aria-hidden="true"
        >
          <svg viewBox="0 0 16 16" width="1em" height="1em">
            <path
              d="M3 6l5 5 5-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="square"
            />
          </svg>
        </span>
      </button>
      <div
        ref={listaRef}
        id={listaId}
        popover="auto"
        className="vista-popover"
        onToggle={(evento) => {
          if (!(evento.nativeEvent instanceof ToggleEvent)) return
          setAbierto(evento.nativeEvent.newState === 'open')
        }}
      >
        <ul className="combo-lista" role="listbox">
          {VISTAS.map((cada, indiceVista) => (
            <li key={cada.id} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={cada.id === vista || indiceVista === activo}
                onClick={() => elegir(cada.id)}
              >
                {etiqueta(cada)}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export function PanelFichaje() {
  const [ahora, setAhora] = useState(() => new Date())
  const [vista, setVista] = useState<Vista>('aprobaciones')
  const [filtroLocal, setFiltroLocal] = useState<FiltroDeSucursal>('todas')
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const hoy = diaEnLima(ahora)
  const partesHoy = partirHoy(hoy)
  const [mesVista, setMesVista] = useState({
    anio: partesHoy.anio,
    mes: partesHoy.mes,
  })
  const cola = usarColaFichaje()
  const delMes = usarMesFichaje(mesVista.anio, mesVista.mes)
  const deHoy = usarMesFichaje(partesHoy.anio, partesHoy.mes)
  const { personas: roster, horarios } = usarRosterFichaje()
  const ultimo = usarUltimoFichaje()
  const tablaRef = useRef<HTMLDivElement>(null)
  const idTabs = useId()

  useEffect(() => {
    const relojId = window.setInterval(() => setAhora(new Date()), 1000)
    return () => window.clearInterval(relojId)
  }, [])

  const solicitudes = useMemo(
    () => filtrarFichajesPorSucursal(cola.solicitudes, filtroLocal),
    [cola.solicitudes, filtroLocal],
  )
  const marcasDelMes = useMemo(
    () => filtrarFichajesPorSucursal(delMes.marcas, filtroLocal),
    [delMes.marcas, filtroLocal],
  )
  const marcasFiltradasDeHoy = useMemo(
    () => filtrarFichajesPorSucursal(deHoy.marcas, filtroLocal),
    [deHoy.marcas, filtroLocal],
  )
  const filas = useMemo(
    () => filasDelMes(marcasDelMes, mesVista.anio, mesVista.mes, hoy),
    [marcasDelMes, mesVista.anio, mesVista.mes, hoy],
  )
  const globales = sumarTotales(filas.map((fila) => fila.totales))
  const fichajesDelMes = marcasDelMes.filter(
    (marca) => marca.estadoDia !== 'falta',
  ).length
  const indice = VISTAS.find((cada) => cada.id === vista)?.indice ?? 0
  const anterior = desplazar(mesVista.anio, mesVista.mes, -1)
  const siguiente = desplazar(mesVista.anio, mesVista.mes, 1)

  async function aprobar(ids: readonly string[], clave: string): Promise<void> {
    setError(null)
    setOcupado(clave)
    try {
      const respuesta = await aprobarFichajesFn({ data: { ids: [...ids] } })
      if (!respuesta.ok) setError(mensajeDe(respuesta))
    } finally {
      setOcupado(null)
    }
  }

  async function rechazar(id: string): Promise<void> {
    setError(null)
    setOcupado(`no-${id}`)
    try {
      const respuesta = await rechazarFichajeFn({ data: { id } })
      if (!respuesta.ok) setError(mensajeDe(respuesta))
    } finally {
      setOcupado(null)
    }
  }

  function exportar(): void {
    const lineas = [ENCABEZADO_CSV_FICHAJE]
    for (const fila of filas) {
      for (const celda of fila.celdas) {
        if (celda.clase === 'domingo' || celda.clase === 'proximo') {
          continue
        }
        const iso = isoDeDia(mesVista.anio, mesVista.mes, celda.dia)
        const registro = fila.registros[celda.dia]
        lineas.push(
          lineaDeCsvFichaje({
            trabajador: fila.nombre,
            dia: iso,
            estado: celda.clase,
            horaEntrada: registro?.hora ?? null,
            horaSalida: registro?.horaSalida ?? null,
          }),
        )
      }
    }
    const blob = new Blob([lineas.join('\n')], {
      type: 'text/csv;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const enlace = document.createElement('a')
    enlace.href = url
    enlace.download = `fichaje-${isoDeDia(mesVista.anio, mesVista.mes, 1).slice(0, 7)}.csv`
    enlace.click()
    URL.revokeObjectURL(url)
  }

  const marcasDeHoy = new Map<string, MarcaAprobada>()
  for (const marca of marcasFiltradasDeHoy) {
    if (marca.diaLima === hoy) marcasDeHoy.set(marca.nombreClave, marca)
  }
  const sucursalSugerida: Local =
    filtroLocal === 'todas' ? 'lampa' : filtroLocal

  return (
    <div className="fichaje">
      <h1 className="sr">Fichaje</h1>
      <div className="wrap app">
        <nav className="nav" aria-label="Cambio de vista">
          <div
            className="seg"
            role="tablist"
            style={{ '--indice': indice } as CSSProperties}
          >
            {VISTAS.map((cada) => (
              <button
                key={cada.id}
                type="button"
                role="tab"
                id={`${idTabs}-${cada.id}`}
                aria-selected={vista === cada.id}
                aria-controls={`${idTabs}-panel-${cada.id}`}
                onClick={() => {
                  setVista(cada.id)
                  setError(null)
                }}
              >
                <b>{cada.numero}</b> {cada.etiqueta}
                {cada.id === 'aprobaciones' ? (
                  <span className="badge">{solicitudes.length}</span>
                ) : null}
              </button>
            ))}
          </div>
          <SelectorDeVista
            vista={vista}
            pendientes={solicitudes.length}
            onElegir={(elegida) => {
              setVista(elegida)
              setError(null)
            }}
          />
          <div className="nav-acciones">
            <FiltroDeLocal filtro={filtroLocal} onElegir={setFiltroLocal} />
            {LOCALES.map((sucursal) => (
              <EnlacesDeSucursal key={sucursal} sucursal={sucursal} />
            ))}
          </div>
        </nav>

        <main>
          {vista === 'aprobaciones' ? (
            <section
              className="view v1"
              role="tabpanel"
              id={`${idTabs}-panel-aprobaciones`}
              aria-labelledby={`${idTabs}-aprobaciones`}
            >
              <div className="inner">
                <div className="view-head">
                  <div>
                    <h2>
                      Solicitudes de <em>entrada y salida</em>
                    </h2>
                    <p className="sub">
                      Antes de las 20:00 el teléfono pide la entrada; desde las
                      20:00, la salida. La hora que queda es la de tu
                      aprobación. La salida se anota en el día en que se envió.
                    </p>
                  </div>
                  <div className="counter">
                    <span className="big">
                      {String(solicitudes.length).padStart(2, '0')}
                    </span>
                    <span className="lbl">Pendientes</span>
                    <span className="live">En espera</span>
                  </div>
                </div>
                <div className="queue-head">
                  <p>Recientes</p>
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={solicitudes.length === 0 || ocupado !== null}
                    aria-busy={ocupado === 'todas'}
                    onClick={() =>
                      void aprobar(
                        solicitudes.map((solicitud) => solicitud.id),
                        'todas',
                      )
                    }
                  >
                    Aprobar todas ✓
                  </button>
                </div>
                {cola.listo && solicitudes.length === 0 ? (
                  <p className="vacio">
                    {filtroLocal === 'todas'
                      ? 'No hay solicitudes pendientes'
                      : `No hay solicitudes de ${ETIQUETA_DE_LOCAL[filtroLocal]}`}
                  </p>
                ) : (
                  <ol className="queue">
                    {solicitudes.map((solicitud, indiceFila) => {
                      const filaOcupada =
                        ocupado === solicitud.id ||
                        ocupado === `no-${solicitud.id}` ||
                        ocupado === 'todas'
                      return (
                        <li
                          className={filaOcupada ? 'req bloqueada' : 'req'}
                          key={solicitud.id}
                          aria-busy={filaOcupada}
                        >
                          <span className="idx">
                            {String(indiceFila + 1).padStart(2, '0')}
                          </span>
                          <span className="ava">
                            {inicialesDe(solicitud.nombre)}
                          </span>
                          <div className="who">
                            <h3>
                              {solicitud.nombre}
                              {solicitud.tipo === 'salida' ? (
                                <span className="sello-sucursal sello-salida">
                                  Salida
                                </span>
                              ) : null}
                              <span className="sello-sucursal">
                                {ETIQUETA_DE_LOCAL[solicitud.sucursal]}
                              </span>
                            </h3>
                            <p className="sub">
                              {solicitud.tipo === 'salida'
                                ? 'Solicitud de salida'
                                : 'Solicitud de entrada'}
                            </p>
                          </div>
                          <div className="when">
                            <span className="time">
                              {solicitud.solicitadaEn === null
                                ? '—'
                                : horaCorta(solicitud.solicitadaEn)}
                            </span>
                          </div>
                          <div className="acts">
                            <button
                              type="button"
                              className="btn ok"
                              aria-busy={ocupado === solicitud.id}
                              disabled={ocupado !== null}
                              onClick={() =>
                                void aprobar([solicitud.id], solicitud.id)
                              }
                            >
                              ✓ Aprobar
                            </button>
                            <button
                              type="button"
                              className="btn no"
                              aria-busy={ocupado === `no-${solicitud.id}`}
                              disabled={ocupado !== null}
                              onClick={() => void rechazar(solicitud.id)}
                            >
                              ✕ Rechazar
                            </button>
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                )}
                {error !== null ? (
                  <p className="alerta" role="alert">
                    {error}
                  </p>
                ) : (
                  <p className="q-note">{notaDeConteo(filtroLocal)}</p>
                )}
              </div>
            </section>
          ) : null}

          {vista === 'manual' ? (
            <FormularioManual
              idTabs={idTabs}
              ahora={ahora}
              hoy={hoy}
              sucursalSugerida={sucursalSugerida}
              roster={roster.map((persona) => persona.nombre)}
              ultimo={ultimo}
              marcasDeHoy={marcasDeHoy}
              nombresRoster={roster}
              error={error}
              onError={setError}
              ocupado={ocupado === 'manual'}
              onOcupado={(valor) => setOcupado(valor ? 'manual' : null)}
            />
          ) : null}

          {vista === 'historico' ? (
            <section
              className="view v3"
              role="tabpanel"
              id={`${idTabs}-panel-historico`}
              aria-labelledby={`${idTabs}-historico`}
            >
              <div className="view-head">
                <div>
                  <h2>
                    Histórico del <em>mes</em>
                  </h2>
                  <p className="sub">
                    Lunes a sábado. El domingo queda en gris. Cada 3 tardanzas
                    del mes cuentan como 1 falta en los totales.
                  </p>
                </div>
                <div className="mnav">
                  <button
                    type="button"
                    title="Mes anterior"
                    onClick={() => setMesVista(anterior)}
                  >
                    ◀ {mesCorto(anterior.anio, anterior.mes)}
                  </button>
                  <span className="cur">
                    {etiquetaMes(mesVista.anio, mesVista.mes)}
                  </span>
                  <button
                    type="button"
                    title="Mes siguiente"
                    onClick={() => setMesVista(siguiente)}
                  >
                    {mesCorto(siguiente.anio, siguiente.mes)} ▶
                  </button>
                </div>
              </div>
              <div className="h-tools">
                <div className="legend">
                  <span>
                    <i className="sw p" />
                    Presente
                  </span>
                  <span>
                    <i className="sw t" />
                    Tardanza
                  </span>
                  <span>
                    <i className="sw f" />
                    Falta
                  </span>
                  <span>
                    <i className="sw j" />
                    Justificado
                  </span>
                  <span>
                    <i className="sw x" />
                    Domingo
                  </span>
                  <span>
                    <i className="sw n" />
                    Próximo
                  </span>
                  <span>
                    <i className="sw s" />
                    Solo salida
                  </span>
                </div>
              </div>
              <div className="stats">
                <div className="stat">
                  <span className="n">{fichajesDelMes}</span>
                  <span className="l">Fichajes del mes</span>
                </div>
                <div className="stat">
                  <span className="n">{globales.porcentaje}%</span>
                  <span className="l">Asistencia global</span>
                  <div className="mini-bar">
                    <i style={{ width: `${globales.porcentaje}%` }} />
                  </div>
                </div>
                <div className="stat t">
                  <span className="n">
                    {String(globales.tardanzas).padStart(2, '0')}
                  </span>
                  <span className="l">Tardanzas</span>
                </div>
                <div className="stat f">
                  <span className="n">
                    {String(globales.faltas).padStart(2, '0')}
                  </span>
                  <span className="l">Faltas</span>
                </div>
              </div>
              <div className="historial" ref={tablaRef}>
                <div className="panel table-wrap mes-ancho">
                  <table>
                    <thead>
                      <tr>
                        <th>Trabajador</th>
                        <th className="days-h">
                          {Array.from(
                            {
                              length: cantidadDeDias(
                                mesVista.anio,
                                mesVista.mes,
                              ),
                            },
                            (_, indiceDia) => {
                              const dia = indiceDia + 1
                              const iso = isoDeDia(
                                mesVista.anio,
                                mesVista.mes,
                                dia,
                              )
                              return (
                                <span
                                  key={iso}
                                  className={
                                    esDomingoEnLima(iso) ? 'dh wk' : 'dh'
                                  }
                                >
                                  {String(dia).padStart(2, '0')}
                                </span>
                              )
                            },
                          )}
                        </th>
                        <th className="cnt">P</th>
                        <th className="cnt">T</th>
                        <th className="cnt">F</th>
                        <th className="cnt">J</th>
                        <th>% Asist.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filas.map((fila) => (
                        <FilaAncha
                          key={fila.nombreClave}
                          fila={fila}
                          horario={horarios[fila.nombreClave]}
                        />
                      ))}
                    </tbody>
                  </table>
                  <div className="tfoot">
                    <span>
                      ■ {filas.length} trabajadores ·{' '}
                      {diasLaboralesPasados(mesVista.anio, mesVista.mes, hoy)}{' '}
                      días laborales transcurridos
                    </span>
                    <span className="tfoot-acts">
                      <button
                        type="button"
                        className="btn ghost"
                        onClick={exportar}
                      >
                        Exportar CSV
                      </button>
                      <button
                        type="button"
                        className="btn primary"
                        onClick={() =>
                          tablaRef.current?.scrollIntoView({ block: 'nearest' })
                        }
                      >
                        Ver detalle
                      </button>
                    </span>
                  </div>
                </div>
                <HistoricoEstrecho
                  filas={filas}
                  anio={mesVista.anio}
                  mes={mesVista.mes}
                  horarios={horarios}
                  diasLaborales={diasLaboralesPasados(
                    mesVista.anio,
                    mesVista.mes,
                    hoy,
                  )}
                  onExportar={exportar}
                />
              </div>
            </section>
          ) : null}
        </main>
      </div>
    </div>
  )
}

function diasLaboralesPasados(anio: number, mes: number, hoy: string): number {
  let cuenta = 0
  const total = cantidadDeDias(anio, mes)
  for (let dia = 1; dia <= total; dia += 1) {
    const iso = isoDeDia(anio, mes, dia)
    if (iso >= hoy) break
    if (!esDomingoEnLima(iso)) cuenta += 1
  }
  return cuenta
}

function FormularioManual({
  idTabs,
  ahora,
  hoy,
  sucursalSugerida,
  roster,
  ultimo,
  marcasDeHoy,
  nombresRoster,
  error,
  onError,
  ocupado,
  onOcupado,
}: {
  readonly idTabs: string
  readonly ahora: Date
  readonly hoy: string
  readonly sucursalSugerida: Local
  readonly roster: readonly string[]
  readonly ultimo: ReturnType<typeof usarUltimoFichaje>
  readonly marcasDeHoy: ReadonlyMap<string, MarcaAprobada>
  readonly nombresRoster: readonly { clave: string; nombre: string }[]
  readonly error: string | null
  readonly onError: (mensaje: string | null) => void
  readonly ocupado: boolean
  readonly onOcupado: (valor: boolean) => void
}) {
  const [nombre, setNombre] = useState('')
  const [sucursal, setSucursal] = useState<Local>(sucursalSugerida)
  const [fecha, setFecha] = useState(hoy)
  const [hora, setHora] = useState(horaCorta(ahora))
  const [estado, setEstado] = useState<EstadoDeMarca>('presente')
  const [observacion, setObservacion] = useState('')
  const [modo, setModo] = useState<'dia' | 'semana'>('dia')
  const [quitadas, setQuitadas] = useState<ReadonlySet<string>>(() => new Set())
  const [nota, setNota] = useState<string | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)
  const listaId = useId()

  useEffect(() => {
    setSucursal(sucursalSugerida)
  }, [sucursalSugerida])

  const coincidencias = roster.filter((cada) =>
    cada
      .toLocaleLowerCase('es-PE')
      .includes(nombre.trim().toLocaleLowerCase('es-PE')),
  )
  const semana = semanaLaboralEnLima(ahora)
  const elegidas = semana
    .filter((dia) => !quitadas.has(dia.fecha))
    .map((dia) => dia.fecha)

  function alternarDia(fechaDia: string): void {
    setQuitadas((actual) => {
      const siguiente = new Set(actual)
      if (siguiente.has(fechaDia)) siguiente.delete(fechaDia)
      else siguiente.add(fechaDia)
      return siguiente
    })
  }

  async function enviar(evento: FormEvent): Promise<void> {
    evento.preventDefault()
    onError(null)
    setNota(null)
    if (modo === 'semana' && elegidas.length === 0) {
      onError('Elige al menos un día.')
      return
    }
    onOcupado(true)
    try {
      const respuesta = await registrarManualFn({
        data:
          modo === 'dia'
            ? { modo, nombre, fecha, hora, estado, observacion, sucursal }
            : {
                modo,
                nombre,
                fechas: elegidas,
                hora,
                estado,
                observacion,
                sucursal,
              },
      })
      if (!respuesta.ok) {
        onError(mensajeDe(respuesta))
        return
      }
      setNota(respuesta.mensaje ?? null)
      setNombre('')
      setObservacion('')
      setEstado('presente')
    } finally {
      onOcupado(false)
    }
  }

  return (
    <section
      className="view v2"
      role="tabpanel"
      id={`${idTabs}-panel-manual`}
      aria-labelledby={`${idTabs}-manual`}
    >
      <div className="view-head">
        <div>
          <h2>
            Fichaje <em>manual</em>
          </h2>
          <p className="sub">
            Registra la entrada de un trabajador cuando no pudo enviar la
            solicitud desde el teléfono.
          </p>
        </div>
      </div>
      <div className="v2-grid">
        <form className="panel" onSubmit={(evento) => void enviar(evento)}>
          <div className="panel-h">
            <span>Nuevo fichaje manual</span>
          </div>
          <div className="form-cuerpo">
            <div className="field">
              <label htmlFor="f-trab">Trabajador</label>
              <input
                id="f-trab"
                type="text"
                role="combobox"
                aria-expanded={abierto}
                aria-controls={listaId}
                aria-autocomplete="list"
                autoComplete="off"
                required
                value={nombre}
                disabled={ocupado}
                onChange={(evento) => {
                  setNombre(evento.target.value)
                  setAbierto(true)
                  setActivo(0)
                }}
                onFocus={() => setAbierto(true)}
                onBlur={() => setAbierto(false)}
                onKeyDown={(evento) => {
                  if (!abierto || coincidencias.length === 0) return
                  if (evento.key === 'ArrowDown') {
                    evento.preventDefault()
                    setActivo((actual) => (actual + 1) % coincidencias.length)
                  } else if (evento.key === 'ArrowUp') {
                    evento.preventDefault()
                    setActivo(
                      (actual) =>
                        (actual - 1 + coincidencias.length) %
                        coincidencias.length,
                    )
                  } else if (evento.key === 'Enter') {
                    const elegido = coincidencias[activo]
                    if (elegido !== undefined && nombre.trim() !== elegido) {
                      evento.preventDefault()
                      setNombre(elegido)
                      setAbierto(false)
                    }
                  } else if (evento.key === 'Escape') {
                    setAbierto(false)
                  }
                }}
              />
              {abierto && coincidencias.length > 0 ? (
                <ul className="combo-lista" id={listaId} role="listbox">
                  {coincidencias.map((cada, indiceNombre) => (
                    <li key={cada} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={indiceNombre === activo}
                        onMouseDown={(evento) => {
                          evento.preventDefault()
                          setNombre(cada)
                          setAbierto(false)
                        }}
                      >
                        {cada}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <div className="field">
              <span className="lbl" id="sucursal-manual">
                Local
              </span>
              <div
                className="pills"
                role="radiogroup"
                aria-labelledby="sucursal-manual"
              >
                {LOCALES.map((cada) => (
                  <span key={cada}>
                    <input
                      type="radio"
                      name="sucursal-manual"
                      id={`sucursal-${cada}`}
                      checked={sucursal === cada}
                      disabled={ocupado}
                      onChange={() => setSucursal(cada)}
                    />
                    <label htmlFor={`sucursal-${cada}`}>
                      {ETIQUETA_DE_LOCAL[cada]}
                    </label>
                  </span>
                ))}
              </div>
            </div>
            <div className="field">
              <span className="lbl" id="modo-manual">
                Registro
              </span>
              <div
                className="pills"
                role="radiogroup"
                aria-labelledby="modo-manual"
              >
                <span>
                  <input
                    type="radio"
                    name="modo-manual"
                    id="modo-dia"
                    checked={modo === 'dia'}
                    disabled={ocupado}
                    onChange={() => setModo('dia')}
                  />
                  <label htmlFor="modo-dia">Un día</label>
                </span>
                <span>
                  <input
                    type="radio"
                    name="modo-manual"
                    id="modo-semana"
                    checked={modo === 'semana'}
                    disabled={ocupado}
                    onChange={() => setModo('semana')}
                  />
                  <label htmlFor="modo-semana">Varios días</label>
                </span>
              </div>
            </div>
            <div className={modo === 'semana' ? 'row2 manual-semana' : 'row2'}>
              <div>
                <div
                  className={modo === 'dia' ? 'modo-fila abierto' : 'modo-fila'}
                >
                  <div>
                    <div className="field">
                      <label htmlFor="f-fecha">Fecha</label>
                      <input
                        id="f-fecha"
                        type="date"
                        required={modo === 'dia'}
                        value={fecha}
                        disabled={ocupado || modo !== 'dia'}
                        onChange={(evento) => setFecha(evento.target.value)}
                      />
                    </div>
                  </div>
                </div>
                <div
                  className={
                    modo === 'semana' ? 'modo-fila abierto' : 'modo-fila'
                  }
                >
                  <div>
                    <div className="field">
                      <span className="lbl" id="dias-manual">
                        Semana del {semana[0]?.corta} al {semana.at(-1)?.corta}
                      </span>
                      <div
                        className="manual-dias"
                        role="group"
                        aria-labelledby="dias-manual"
                      >
                        {semana.map((dia, indice) => (
                          <button
                            key={dia.fecha}
                            type="button"
                            aria-pressed={!quitadas.has(dia.fecha)}
                            aria-label={`${DIAS_LABORALES[indice]?.nombre ?? dia.etiqueta} ${dia.corta}`}
                            disabled={ocupado || modo !== 'semana'}
                            onClick={() => alternarDia(dia.fecha)}
                          >
                            {DIAS_LABORALES[indice]?.letra ?? dia.inicial}
                            <span className="dia-corta">{dia.corta}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="field">
                <label htmlFor="f-hora">Hora</label>
                <input
                  id="f-hora"
                  type="time"
                  required
                  value={hora}
                  disabled={ocupado}
                  onChange={(evento) => setHora(evento.target.value)}
                />
              </div>
            </div>
            <div className="field">
              <span className="lbl" id="estado-manual">
                Estado
              </span>
              <div
                className="pills"
                role="radiogroup"
                aria-labelledby="estado-manual"
              >
                {ESTADOS.map((cada) => (
                  <span key={cada.id}>
                    <input
                      type="radio"
                      name="estado-manual"
                      id={`estado-${cada.id}`}
                      checked={estado === cada.id}
                      onChange={() => setEstado(cada.id)}
                    />
                    <label htmlFor={`estado-${cada.id}`} data-estado={cada.id}>
                      {cada.etiqueta}
                    </label>
                  </span>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="f-obs">Observaciones</label>
              <textarea
                id="f-obs"
                value={observacion}
                maxLength={400}
                placeholder="Motivo del registro manual, incidencias, etc."
                onChange={(evento) => setObservacion(evento.target.value)}
              />
            </div>
            {error !== null ? (
              <p className="alerta" role="alert">
                {error}
              </p>
            ) : null}
            {nota !== null ? (
              <p className="q-note" role="status">
                {nota}
              </p>
            ) : null}
            <div className="form-acts">
              <button
                type="submit"
                className="btn primary"
                aria-busy={ocupado}
                disabled={ocupado}
              >
                Registrar fichaje →
              </button>
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  setNombre('')
                  setObservacion('')
                  setEstado('presente')
                  setNota(null)
                  onError(null)
                }}
              >
                Limpiar
              </button>
            </div>
          </div>
        </form>
        <aside className="v2-side">
          <div className="panel ticket">
            {ultimo === null ? (
              <>
                <div className="tk-top">
                  <span>Último registro</span>
                  <span>—</span>
                </div>
                <div className="tk-name">Sin registros</div>
                <p className="tk-line">La primera entrada aparecerá aquí.</p>
              </>
            ) : (
              <>
                <div className="tk-top">
                  <span>Último registro</span>
                  <span>{folioDe(ultimo.folio)}</span>
                </div>
                <div className="tk-name">
                  {ultimo.nombre}
                  <span className="sello-sucursal">
                    {ETIQUETA_DE_LOCAL[ultimo.sucursal]}
                  </span>
                </div>
                <p className="tk-line">
                  {ultimo.tipo === 'salida' ? 'Salida' : 'Entrada'}
                </p>
                <hr className="dash" />
                <p className="tk-line">
                  {ultimo.diaLima} · {ultimo.hora}
                </p>
                <p className="tk-line">
                  Tipo: {ultimo.tipo === 'salida' ? 'SALIDA' : 'ENTRADA'}
                </p>
                <hr className="dash" />
                {ultimo.estadoDia === null ? (
                  <span className="stamp">Salida</span>
                ) : (
                  <span className={`stamp ${ultimo.estadoDia}`}>
                    {ETIQUETA_DE_ESTADO[ultimo.estadoDia]}
                  </span>
                )}
                <div className="bc" />
                <p className="bc-n">{folioDe(ultimo.folio)}</p>
              </>
            )}
          </div>
          <EquipoDeHoy nombres={nombresRoster} marcas={marcasDeHoy} />
        </aside>
      </div>
    </section>
  )
}

const DIAS_CORTOS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const

function HistoricoEstrecho({
  filas,
  anio,
  mes,
  horarios,
  diasLaborales,
  onExportar,
}: {
  readonly filas: readonly FilaDelMes[]
  readonly anio: number
  readonly mes: number
  readonly horarios: Readonly<Record<string, HorarioSemanal>>
  readonly diasLaborales: number
  readonly onExportar: () => void
}) {
  const huecos = columnaLunes(isoDeDia(anio, mes, 1))

  return (
    <div className="mes-estrecho">
      {filas.length === 0 ? (
        <p className="vacio">Sin fichajes en este mes</p>
      ) : (
        filas.map((fila) => (
          <FichaDeMes
            key={fila.nombreClave}
            fila={fila}
            huecos={huecos}
            horario={horarios[fila.nombreClave]}
          />
        ))
      )}
      <div className="panel tfoot">
        <span>
          ■ {filas.length} trabajadores · {diasLaborales} días laborales
          transcurridos
        </span>
        <button type="button" className="btn ghost" onClick={onExportar}>
          Exportar CSV
        </button>
      </div>
    </div>
  )
}

function FichaDeMes({
  fila,
  huecos,
  horario,
}: {
  readonly fila: FilaDelMes
  readonly huecos: number
  readonly horario: HorarioSemanal | undefined
}) {
  const idPopover = useId()
  const [diaActivo, setDiaActivo] = useState<number | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const registro =
    diaActivo === null ? null : (fila.registros[diaActivo] ?? null)

  async function borrar(): Promise<void> {
    setOcupado(true)
    setError(null)
    try {
      const respuesta = await eliminarHistorialFn({
        data: { clave: fila.nombreClave },
      })
      if (!respuesta.ok) {
        setError(mensajeDe(respuesta))
        setOcupado(false)
      }
    } catch {
      setError('No se pudo eliminar el historial.')
      setOcupado(false)
    }
  }

  return (
    <article className="panel ficha-mes">
      <div className="ficha-top">
        <b>{fila.nombre}</b>
        <span className="mono">{fila.totales.porcentaje}%</span>
      </div>
      <div className="semana-nombres" aria-hidden="true">
        {DIAS_CORTOS.map((letra, indiceLetra) => (
          <span key={`${letra}-${indiceLetra}`}>{letra}</span>
        ))}
      </div>
      <div className="semana">
        {Array.from({ length: huecos }, (_, indiceHueco) => (
          <span key={`hueco-${indiceHueco}`} className="celda hueco" />
        ))}
        {fila.celdas.map((celda) => (
          <BotonDeDia
            key={celda.dia}
            dia={celda.dia}
            clase={celda.clase}
            idPopover={idPopover}
            variante="tarjeta"
            onElegir={setDiaActivo}
          />
        ))}
      </div>
      <PopoverDeDia id={idPopover} dia={diaActivo} registro={registro} />
      <div className="ficha-pie">
        <p className="ficha-totales">
          <span>P {fila.totales.presentes}</span>
          <span>T {fila.totales.tardanzas}</span>
          <span>F {fila.totales.faltas}</span>
          <span>J {fila.totales.justificados}</span>
        </p>
        <div className="ficha-acciones">
          <BotonHorario
            nombre={fila.nombre}
            clave={fila.nombreClave}
            horario={horario}
          />
          <button
            type="button"
            className="tacho"
            aria-label={`Eliminar historial de ${fila.nombre}`}
            aria-expanded={confirmar}
            disabled={ocupado}
            onClick={() => {
              setError(null)
              setConfirmar((esta) => !esta)
            }}
          >
            <IconoQuitar />
          </button>
        </div>
      </div>
      <div className={confirmar ? 'roster-panel abierto' : 'roster-panel'}>
        <div>
          {confirmar ? (
            <div className="roster-form">
              <p className="sub">
                Se borra el historial de {fila.nombre}. Esta ficha desaparece.
              </p>
              {error !== null ? (
                <p className="alerta" role="alert">
                  {error}
                </p>
              ) : null}
              <div className="form-acts">
                <button
                  type="button"
                  className="btn no"
                  aria-busy={ocupado}
                  disabled={ocupado}
                  onClick={() => void borrar()}
                >
                  Eliminar historial
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  disabled={ocupado}
                  onClick={() => setConfirmar(false)}
                >
                  Volver
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </article>
  )
}

const ETIQUETA_DE_CELDA: Record<string, string> = {
  presente: 'presente',
  tardanza: 'tardanza',
  falta: 'falta',
  justificado: 'justificado',
  domingo: 'domingo',
  proximo: 'todavía no cierra',
  salida: 'solo salida',
}

function notaDeConteo(filtro: FiltroDeSucursal): string {
  const cierre = 'Después es tardanza · 3 tardanzas = 1 falta'
  if (filtro === 'todas') {
    return `■ Lampa hasta las ${textoDeCorte('lampa')} · Paruro hasta las ${textoDeCorte('paruro')} · ${cierre}`
  }
  return `■ Hasta las ${textoDeCorte(filtro)} es presente · ${cierre}`
}

function FilaAncha({
  fila,
  horario,
}: {
  readonly fila: FilaDelMes
  readonly horario: HorarioSemanal | undefined
}) {
  const idPopover = useId()
  const [diaActivo, setDiaActivo] = useState<number | null>(null)
  const registro =
    diaActivo === null ? null : (fila.registros[diaActivo] ?? null)

  return (
    <tr>
      <td className="name">
        <span className="name-linea">
          {fila.nombre}
          <BotonHorario
            nombre={fila.nombre}
            clave={fila.nombreClave}
            horario={horario}
          />
        </span>
        {fila.totales.tardanzas === 0 &&
        fila.totales.faltas === 0 &&
        fila.totales.presentes + fila.totales.justificados > 0 ? (
          <span className="perf">◆ Perfecto</span>
        ) : null}
      </td>
      <td className="days">
        {fila.celdas.map((celda) => (
          <BotonDeDia
            key={celda.dia}
            dia={celda.dia}
            clase={celda.clase}
            idPopover={idPopover}
            variante="tabla"
            onElegir={setDiaActivo}
          />
        ))}
        <PopoverDeDia id={idPopover} dia={diaActivo} registro={registro} />
      </td>
      <td className="cnt">{fila.totales.presentes}</td>
      <td className="cnt t">{fila.totales.tardanzas}</td>
      <td className="cnt f">{fila.totales.faltas}</td>
      <td className="cnt j">{fila.totales.justificados}</td>
      <td className="pct">
        <b>{fila.totales.porcentaje}%</b>
        <div className="bar">
          <i style={{ width: `${fila.totales.porcentaje}%` }} />
        </div>
      </td>
    </tr>
  )
}

function BotonDeDia({
  dia,
  clase,
  idPopover,
  variante,
  onElegir,
}: {
  readonly dia: number
  readonly clase: string
  readonly idPopover: string
  readonly variante: 'tarjeta' | 'tabla'
  readonly onElegir: (dia: number) => void
}) {
  const etiqueta = ETIQUETA_DE_CELDA[clase] ?? clase
  return (
    <button
      type="button"
      className={
        variante === 'tabla'
          ? `d ${claseVisual(clase)}`
          : `celda ${claseVisual(clase)}`
      }
      popoverTarget={idPopover}
      popoverTargetAction="toggle"
      aria-label={`${dia}, ${etiqueta}`}
      onClick={() => onElegir(dia)}
    >
      {variante === 'tarjeta' ? dia : null}
    </button>
  )
}

function PopoverDeDia({
  id,
  dia,
  registro,
}: {
  readonly id: string
  readonly dia: number | null
  readonly registro: RegistroDeDia | null
}) {
  const nodo = useRef<HTMLDivElement>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setError(null)
    setOcupado(false)
  }, [dia, registro?.id])

  async function quitar(): Promise<void> {
    if (registro === null) return
    setOcupado(true)
    setError(null)
    try {
      const respuesta = await eliminarMarcaFn({ data: { id: registro.id } })
      if (!respuesta.ok) {
        setError(mensajeDe(respuesta))
        return
      }
      nodo.current?.hidePopover()
    } catch {
      setError('No se pudo quitar el registro.')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div ref={nodo} id={id} popover="auto" className="dia-popover">
      <p>
        <b>{dia ?? '—'}</b>
        <span>
          {registro === null
            ? 'Sin registro'
            : `E ${registro.hora ?? '—'} · S ${registro.horaSalida ?? '—'}`}
        </span>
      </p>
      {registro !== null ? (
        <button
          type="button"
          className="tacho"
          aria-label={`Eliminar el registro del día ${dia ?? ''}`}
          aria-busy={ocupado}
          disabled={ocupado}
          onClick={() => void quitar()}
        >
          <IconoQuitar />
        </button>
      ) : null}
      {error !== null ? (
        <p className="alerta" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

interface GrupoEditable {
  readonly id: string
  readonly hora: string
  readonly dias: readonly number[]
}

function gruposEditables(horario: HorarioSemanal | undefined): GrupoEditable[] {
  return gruposDesdeHorario(horario).map((grupo, indice) => ({
    id: `g${indice}`,
    hora: grupo.hora,
    dias: grupo.dias,
  }))
}

function BotonHorario({
  nombre,
  clave,
  horario,
}: {
  readonly nombre: string
  readonly clave: string
  readonly horario: HorarioSemanal | undefined
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const tituloId = useId()
  const siguienteId = useRef(0)
  const [grupos, setGrupos] = useState<readonly GrupoEditable[]>(() =>
    gruposEditables(horario),
  )
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const diasSinHora = DIAS_LABORALES.filter(
    (dia) => !grupos.some((grupo) => grupo.dias.includes(dia.indice)),
  )

  function abrir(): void {
    siguienteId.current = 0
    setGrupos(gruposEditables(horario))
    setError(null)
    dialogo.current?.showModal()
  }

  function asignar(id: string, dia: number): void {
    setGrupos((previos) =>
      previos.map((grupo) => {
        const yaEsta = grupo.dias.includes(dia)
        if (grupo.id !== id) {
          return yaEsta
            ? { ...grupo, dias: grupo.dias.filter((cada) => cada !== dia) }
            : grupo
        }
        if (yaEsta) {
          const hayOtro = previos.length > 1
          return hayOtro
            ? { ...grupo, dias: grupo.dias.filter((cada) => cada !== dia) }
            : grupo
        }
        return {
          ...grupo,
          dias: [...grupo.dias, dia].sort((uno, otro) => uno - otro),
        }
      }),
    )
  }

  function cambiarHora(id: string, hora: string): void {
    setGrupos((previos) =>
      previos.map((grupo) => (grupo.id === id ? { ...grupo, hora } : grupo)),
    )
  }

  function agregarHora(): void {
    siguienteId.current += 1
    setGrupos((previos) => [
      ...previos,
      {
        id: `n${siguienteId.current}`,
        hora: HORA_DE_ENTRADA_TEXTO,
        dias: [],
      },
    ])
  }

  function quitarHora(id: string): void {
    setGrupos((previos) => {
      const quitado = previos.find((grupo) => grupo.id === id)
      const resto = previos.filter((grupo) => grupo.id !== id)
      const primero = resto[0]
      if (quitado === undefined || primero === undefined) return previos
      return resto.map((grupo, indice) =>
        indice === 0
          ? {
              ...grupo,
              dias: [...grupo.dias, ...quitado.dias].sort(
                (uno, otro) => uno - otro,
              ),
            }
          : grupo,
      )
    })
  }

  async function guardar(evento: FormEvent): Promise<void> {
    evento.preventDefault()
    const dias: Record<string, string> = {}
    for (const grupo of grupos) {
      if (grupo.dias.length === 0) continue
      const minutos = minutosDeHora(grupo.hora)
      if (minutos === null) {
        setError('Elige una hora válida.')
        return
      }
      const texto = textoDeMinutos(minutos)
      for (const dia of grupo.dias) dias[String(dia)] = texto
    }
    if (DIAS_LABORALES.some((dia) => dias[String(dia.indice)] === undefined)) {
      setError('Asigna todos los días laborales a una hora.')
      return
    }
    setOcupado(true)
    setError(null)
    try {
      const respuesta = await fijarHorarioEntradaFn({
        data: { clave, dias },
      })
      if (!respuesta.ok) {
        setError(mensajeDe(respuesta))
        return
      }
      dialogo.current?.close()
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className="reloj"
        aria-haspopup="dialog"
        aria-label={`Horario de entrada de ${nombre}`}
        onClick={abrir}
      >
        <IconoReloj />
      </button>
      <dialog
        ref={dialogo}
        className="horario-dialogo"
        aria-labelledby={tituloId}
        {...{ closedby: 'any' }}
        onClick={(evento) => {
          if (evento.target === dialogo.current) dialogo.current?.close()
        }}
        onCancel={(evento) => {
          if (ocupado) evento.preventDefault()
        }}
      >
        <form
          onSubmit={(evento) => {
            void guardar(evento)
          }}
        >
          <h2 id={tituloId}>Horario de {nombre}</h2>
          <p className="sub">
            Marca qué días comparten cada hora. La tolerancia del local se suma
            a esa hora: {REGLAS_POR_SUCURSAL.lampa.toleranciaMin} min en Lampa y{' '}
            {REGLAS_POR_SUCURSAL.paruro.toleranciaMin} min en Paruro. El domingo
            no cuenta.
          </p>
          {grupos.map((grupo, indice) => (
            <div className="horario-grupo" key={grupo.id}>
              <div className="field">
                <label htmlFor={`${tituloId}-hora-${grupo.id}`}>
                  Hora {indice + 1}
                </label>
                <input
                  id={`${tituloId}-hora-${grupo.id}`}
                  type="time"
                  value={grupo.hora}
                  required={grupo.dias.length > 0}
                  disabled={ocupado}
                  onChange={(evento) =>
                    cambiarHora(grupo.id, evento.target.value)
                  }
                />
              </div>
              <div
                className="horario-dias"
                role="group"
                aria-label={`Días con la hora ${indice + 1}`}
              >
                {DIAS_LABORALES.map((dia) => {
                  const activo = grupo.dias.includes(dia.indice)
                  return (
                    <button
                      key={dia.indice}
                      type="button"
                      aria-pressed={activo}
                      aria-label={`${dia.nombre}, hora ${indice + 1}`}
                      disabled={ocupado}
                      onClick={() => asignar(grupo.id, dia.indice)}
                    >
                      {dia.letra}
                    </button>
                  )
                })}
              </div>
              {grupos.length > 1 ? (
                <button
                  type="button"
                  className="horario-quitar"
                  aria-label={`Quitar la hora ${indice + 1}`}
                  disabled={ocupado}
                  onClick={() => quitarHora(grupo.id)}
                >
                  ×
                </button>
              ) : null}
              <p className="sub horario-tolerancia">
                Presente hasta las {textoDeCorte('lampa', grupo.hora)} en Lampa
                y hasta las {textoDeCorte('paruro', grupo.hora)} en Paruro.
              </p>
            </div>
          ))}
          <button
            type="button"
            className="btn ghost horario-otra"
            disabled={ocupado}
            onClick={agregarHora}
          >
            Otra hora
          </button>
          {diasSinHora.length > 0 ? (
            <p className="sub horario-otra">
              Sin hora: {diasSinHora.map((dia) => dia.nombre).join(', ')}.
            </p>
          ) : null}
          {error !== null ? (
            <p className="alerta" role="alert">
              {error}
            </p>
          ) : null}
          <div className="form-acts">
            <button
              type="submit"
              className="btn primary"
              aria-busy={ocupado}
              disabled={ocupado}
            >
              Guardar
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={ocupado}
              onClick={() => dialogo.current?.close()}
            >
              Cancelar
            </button>
          </div>
        </form>
      </dialog>
    </>
  )
}

function IconoReloj() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="8"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M12 8v4l3 2" />
    </svg>
  )
}

const FILTROS_DE_LOCAL: readonly {
  id: FiltroDeSucursal
  etiqueta: string
}[] = [
  { id: 'todas', etiqueta: 'Todos' },
  { id: 'lampa', etiqueta: 'Lampa' },
  { id: 'paruro', etiqueta: 'Paruro' },
]

function FiltroDeLocal({
  filtro,
  onElegir,
}: {
  readonly filtro: FiltroDeSucursal
  readonly onElegir: (filtro: FiltroDeSucursal) => void
}) {
  return (
    <div className="filtro-local" role="group" aria-label="Local">
      {FILTROS_DE_LOCAL.map((cada) => (
        <button
          key={cada.id}
          type="button"
          aria-pressed={filtro === cada.id}
          onClick={() => onElegir(cada.id)}
        >
          {cada.etiqueta}
        </button>
      ))}
    </div>
  )
}

function EnlacesDeSucursal({ sucursal }: { readonly sucursal: Local }) {
  const etiqueta = ETIQUETA_DE_LOCAL[sucursal]
  const [copiado, setCopiado] = useState(false) // pragma: allowlist secret
  const ruta = `/fichar/${sucursal}`

  useEffect(() => {
    if (!copiado) return
    const id = window.setTimeout(() => setCopiado(false), 1600) // pragma: allowlist secret
    return () => window.clearTimeout(id)
  }, [copiado])

  async function copiar(): Promise<void> {
    const enlace = `${window.location.origin}${ruta}`
    try {
      await navigator.clipboard.writeText(enlace)
      setCopiado(true)
    } catch {
      setCopiado(false) // pragma: allowlist secret
    }
  }

  return (
    <div className="enlace-sucursal">
      <a
        className="user"
        href={ruta}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Abrir fichaje de ${etiqueta}`}
      >
        <span className="user-texto">{etiqueta}</span>
        <span className="user-icono" aria-hidden="true">
          <IconoEnlace />
        </span>
      </a>
      <button
        type="button"
        className="icono"
        aria-label={
          copiado
            ? `Enlace de ${etiqueta} copiado`
            : `Copiar enlace de ${etiqueta}`
        }
        onClick={() => void copiar()}
      >
        {copiado ? '✓' : <IconoCopiar />}
      </button>
      <button
        type="button"
        className="icono"
        aria-label={`Compartir ${etiqueta} por WhatsApp`}
        onClick={() => {
          const enlace = `${window.location.origin}${ruta}`
          const texto = `Solicita tu entrada en ${etiqueta}: ${enlace}`
          window.open(
            `https://wa.me/?text=${encodeURIComponent(texto)}`,
            '_blank',
            'noopener,noreferrer',
          )
        }}
      >
        <IconoWhatsApp />
      </button>
    </div>
  )
}

function IconoCopiar() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <rect
        x="8"
        y="8"
        width="12"
        height="12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M4 16V4h12" />
    </svg>
  )
}

function IconoEnlace() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        d="M14 5h5v5M19 5l-8 8M10 5H5v14h14v-5"
      />
    </svg>
  )
}

function IconoWhatsApp() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="currentColor"
        d="M20.5 3.5A11 11 0 0 0 2.1 17.2L1 23l6-1.6A11 11 0 0 0 20.5 3.5zM12 20.4a9.2 9.2 0 0 1-4.7-1.3l-.3-.2-3.6.9.9-3.5-.2-.3A9.2 9.2 0 1 1 12 20.4zm5.1-6.9c-.3-.1-1.6-.8-1.8-.9s-.4-.1-.6.2-.7.9-.9 1.1-.3.2-.6.1a7.6 7.6 0 0 1-2.2-1.4 8.4 8.4 0 0 1-1.5-1.9c-.2-.3 0-.4.1-.6l.4-.5.2-.3a.5.5 0 0 0 0-.5c-.1-.1-.6-1.5-.8-2s-.4-.5-.6-.5h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-1 2.2 5.3 5.3 0 0 0 1.1 2.8 12 12 0 0 0 4.6 4.1 5 5 0 0 0 2.2.6 2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .2-1.3c-.1-.2-.3-.2-.6-.3z"
      />
    </svg>
  )
}

function EquipoDeHoy({
  nombres,
  marcas,
}: {
  readonly nombres: readonly { clave: string; nombre: string }[]
  readonly marcas: ReadonlyMap<string, MarcaAprobada>
}) {
  const vistos = new Set(nombres.map((persona) => persona.clave))
  const extras = [...marcas.values()].filter(
    (marca) => !vistos.has(marca.nombreClave),
  )
  const filas = [
    ...nombres.map((persona) => ({
      clave: persona.clave,
      nombre: persona.nombre,
      marca: marcas.get(persona.clave) ?? null,
    })),
    ...extras.map((marca) => ({
      clave: marca.nombreClave,
      nombre: marca.nombre,
      marca,
    })),
  ]

  return (
    <div className="panel roster">
      <div className="panel-h">
        <span>Equipo en turno</span>
        <span>{filas.length}</span>
      </div>
      {filas.length === 0 ? (
        <p className="vacio">Todavía no hay trabajadores</p>
      ) : (
        <ul>
          {filas.map((fila) => (
            <FilaDeEquipo key={fila.clave} fila={fila} />
          ))}
        </ul>
      )}
    </div>
  )
}

function FilaDeEquipo({
  fila,
}: {
  readonly fila: {
    clave: string
    nombre: string
    marca: MarcaAprobada | null
  }
}) {
  const [modo, setModo] = useState<'ver' | 'editar' | 'borrar' | 'sacar'>('ver')
  const [hora, setHora] = useState('10:00')
  const [horaSalida, setHoraSalida] = useState('')
  const [sucursal, setSucursal] = useState<Local>('lampa')
  const [estado, setEstado] = useState<EstadoDeMarca>('presente')
  const [observacion, setObservacion] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const marca = fila.marca
  const clase =
    marca === null || marca.estadoDia === null
      ? 'n'
      : claseVisual(marca.estadoDia)
  const texto = textoDeMarca(marca)

  function abrirEdicion(): void {
    if (marca === null) return
    setHora(marca.horaEntrada === null ? '10:00' : horaCorta(marca.horaEntrada))
    setHoraSalida(marca.horaSalida === null ? '' : horaCorta(marca.horaSalida))
    setSucursal(marca.sucursal)
    setEstado(marca.estadoDia ?? 'presente')
    setObservacion(marca.observacion ?? '')
    setError(null)
    setModo('editar')
  }

  async function guardar(): Promise<void> {
    if (marca === null) return
    setOcupado(true)
    setError(null)
    try {
      const respuesta = await editarMarcaFn({
        data: { id: marca.id, hora, horaSalida, estado, observacion, sucursal },
      })
      if (!respuesta.ok) {
        setError(mensajeDe(respuesta))
        return
      }
      setModo('ver')
    } finally {
      setOcupado(false)
    }
  }

  async function sacarDelEquipo(): Promise<void> {
    setOcupado(true)
    setError(null)
    try {
      const respuesta = await quitarDelEquipoFn({ data: { clave: fila.clave } })
      if (!respuesta.ok) {
        setError(mensajeDe(respuesta))
        return
      }
      setModo('ver')
    } finally {
      setOcupado(false)
    }
  }

  async function quitar(): Promise<void> {
    if (marca === null) return
    setOcupado(true)
    setError(null)
    try {
      const respuesta = await eliminarMarcaFn({ data: { id: marca.id } })
      if (!respuesta.ok) {
        setError(mensajeDe(respuesta))
        return
      }
      setModo('ver')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <li>
      <div className="roster-fila">
        <span className="mini">{inicialesDe(fila.nombre)}</span>
        <span className="n">{fila.nombre}</span>
        <span className={`st marcas ${clase}`}>
          <i />
          {texto}
          {marca !== null ? (
            <span className="sello-sucursal">
              {ETIQUETA_DE_LOCAL[marca.sucursal]}
            </span>
          ) : null}
        </span>
        {marca === null ? (
          <span className="roster-acciones">
            <button
              type="button"
              className="icono peligro"
              aria-label={`Quitar a ${fila.nombre} del equipo`}
              aria-expanded={modo === 'sacar'}
              onClick={() => {
                setError(null)
                setModo(modo === 'sacar' ? 'ver' : 'sacar')
              }}
            >
              <IconoQuitar />
            </button>
          </span>
        ) : (
          <span className="roster-acciones">
            <button
              type="button"
              className="icono"
              aria-label={`Editar fichaje de ${fila.nombre}`}
              aria-expanded={modo === 'editar'}
              onClick={() => {
                if (modo === 'editar') setModo('ver')
                else abrirEdicion()
              }}
            >
              <IconoLapiz />
            </button>
            <button
              type="button"
              className="icono peligro"
              aria-label={`Quitar entrada de ${fila.nombre}`}
              aria-expanded={modo === 'borrar'}
              onClick={() => {
                setError(null)
                setModo(modo === 'borrar' ? 'ver' : 'borrar')
              }}
            >
              <IconoQuitar />
            </button>
          </span>
        )}
      </div>
      <div className={modo === 'ver' ? 'roster-panel' : 'roster-panel abierto'}>
        <div>
          {modo === 'editar' ? (
            <div className="roster-form">
              <div className="horas-marca">
                <div className="field">
                  <label htmlFor={`hora-${fila.clave}`}>Hora de entrada</label>
                  <input
                    id={`hora-${fila.clave}`}
                    type="time"
                    value={hora}
                    required
                    disabled={ocupado}
                    onChange={(evento) => setHora(evento.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`salida-${fila.clave}`}>Hora de salida</label>
                  <input
                    id={`salida-${fila.clave}`}
                    type="time"
                    value={horaSalida}
                    disabled={ocupado}
                    onChange={(evento) => setHoraSalida(evento.target.value)}
                  />
                </div>
              </div>
              <div
                className="pills"
                role="radiogroup"
                aria-label={`Local de ${fila.nombre}`}
              >
                {LOCALES.map((cada) => (
                  <span key={cada}>
                    <input
                      type="radio"
                      name={`sucursal-${fila.clave}`}
                      id={`eq-${fila.clave}-sucursal-${cada}`}
                      checked={sucursal === cada}
                      disabled={ocupado}
                      onChange={() => setSucursal(cada)}
                    />
                    <label htmlFor={`eq-${fila.clave}-sucursal-${cada}`}>
                      {ETIQUETA_DE_LOCAL[cada]}
                    </label>
                  </span>
                ))}
              </div>
              <div className="pills" role="radiogroup" aria-label="Estado">
                {ESTADOS.map((cada) => (
                  <span key={cada.id}>
                    <input
                      type="radio"
                      name={`estado-${fila.clave}`}
                      id={`eq-${fila.clave}-${cada.id}`}
                      checked={estado === cada.id}
                      onChange={() => setEstado(cada.id)}
                    />
                    <label
                      htmlFor={`eq-${fila.clave}-${cada.id}`}
                      data-estado={cada.id}
                    >
                      {cada.etiqueta}
                    </label>
                  </span>
                ))}
              </div>
              {error !== null ? (
                <p className="alerta" role="alert">
                  {error}
                </p>
              ) : null}
              <div className="form-acts">
                <button
                  type="button"
                  className="btn primary"
                  aria-busy={ocupado}
                  disabled={ocupado}
                  onClick={() => void guardar()}
                >
                  Guardar
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setModo('ver')}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : null}
          {modo === 'borrar' ? (
            <div className="roster-form">
              <p className="sub">
                Se quita la entrada de hoy. {fila.nombre} queda sin fichar.
              </p>
              {error !== null ? (
                <p className="alerta" role="alert">
                  {error}
                </p>
              ) : null}
              <div className="form-acts">
                <button
                  type="button"
                  className="btn no"
                  aria-busy={ocupado}
                  disabled={ocupado}
                  onClick={() => void quitar()}
                >
                  Quitar entrada
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setModo('ver')}
                >
                  Volver
                </button>
              </div>
            </div>
          ) : null}
          {modo === 'sacar' ? (
            <div className="roster-form">
              <p className="sub">
                {fila.nombre} sale del equipo. El histórico del mes se conserva.
              </p>
              {error !== null ? (
                <p className="alerta" role="alert">
                  {error}
                </p>
              ) : null}
              <div className="form-acts">
                <button
                  type="button"
                  className="btn no"
                  aria-busy={ocupado}
                  disabled={ocupado}
                  onClick={() => void sacarDelEquipo()}
                >
                  Quitar del equipo
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setModo('ver')}
                >
                  Volver
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </li>
  )
}

function IconoLapiz() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        d="M4 20h4l10-10-4-4L4 16v4zM13 7l4 4"
      />
    </svg>
  )
}

function IconoQuitar() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        d="M5 7h14M9 7V5h6v2M8 7l1 13h6l1-13"
      />
    </svg>
  )
}
