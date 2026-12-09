import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { CabeceraAdmin } from '../administracion/cabecera-admin.tsx'
import { usarNotificaciones } from '../notificaciones/almacen.ts'
import { Boton } from '../../ui/componentes/primitivas.tsx'
import {
  avisosSireFn,
  consultarTicketSireFn,
  exportarRvieFn,
  guardarCredencialesSireFn,
  guardarProveedorSireFn,
  importarRceFn,
  importarRvieFn,
  leerRceFn,
  leerRvieFn,
  pedirRceFn,
  pedirRvieFn,
  verCredencialesSireFn,
} from './sire.funciones.ts'
import type { AvisoDeCruce, VistaDeCredenciales } from './sire.funciones.ts'

type Pestaña = 'ventas' | 'compras' | 'avisos' | 'credenciales'

const PESTAÑAS: readonly { id: Pestaña; etiqueta: string }[] = [
  { id: 'ventas', etiqueta: 'Ventas (RVIE)' },
  { id: 'compras', etiqueta: 'Compras (RCE)' },
  { id: 'avisos', etiqueta: 'Avisos del cruce' },
  { id: 'credenciales', etiqueta: 'Credenciales SOL' },
]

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

const control =
  'h-9 rounded-full border border-borde bg-papel px-3 text-sm text-tinta transition-[border-color,box-shadow] duration-rapida ease-salida focus-visible:border-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tinta/10'

export function PanelSire() {
  const mostrar = usarNotificaciones((s) => s.mostrar)
  const [pestaña, setPestaña] = useState<Pestaña>('ventas')
  const [periodo, setPeriodo] = useState(periodoActual)
  const [busqueda, setBusqueda] = useState('')
  const [ocupado, setOcupado] = useState(false) // pragma: allowlist secret
  const [filas, setFilas] = useState<readonly Record<string, unknown>[]>([])
  const [avisos, setAvisos] = useState<readonly AvisoDeCruce[]>([])
  const [ticket, setTicket] = useState<string | null>(null)
  const [credenciales, setCredenciales] = useState<VistaDeCredenciales | null>(
    null,
  )

  useEffect(() => {
    let vigente = true
    void verCredencialesSireFn().then((respuesta) => {
      if (!vigente) return
      if (respuesta.ok && respuesta.valor) {
        setCredenciales(respuesta.valor)
        return
      }
      mostrar({
        tono: 'error',
        mensaje:
          respuesta.error?.mensaje ?? 'No se pudo leer el registro de empresa.',
      })
    })
    return () => {
      vigente = false // pragma: allowlist secret
    }
  }, [])

  async function correr<T>(
    trabajo: () => Promise<
      | {
          ok: boolean
          valor?: T
          error?: { mensaje: string }
        }
      | undefined
    >,
  ): Promise<T | null> {
    setOcupado(true)
    try {
      const respuesta = await trabajo()
      if (
        respuesta === undefined ||
        !respuesta.ok ||
        respuesta.valor === undefined
      ) {
        mostrar({
          tono: 'error',
          mensaje: respuesta?.error?.mensaje ?? 'No se pudo completar.',
        })
        return null
      }
      return respuesta.valor
    } finally {
      setOcupado(false) // pragma: allowlist secret
    }
  }

  async function cargarLibro(libro: 'ventas' | 'compras') {
    const respuesta =
      libro === 'ventas'
        ? await leerRvieFn({ data: { periodo } })
        : await leerRceFn({ data: { periodo } })
    if (respuesta.ok) {
      setFilas(
        (respuesta.valor?.filas as Record<string, unknown>[] | undefined) ?? [],
      )
      setTicket(respuesta.valor?.ticket ?? null)
    }
  }

  useEffect(() => {
    if (pestaña === 'ventas' || pestaña === 'compras') {
      void cargarLibro(pestaña)
    }
    if (pestaña === 'avisos') {
      void avisosSireFn({ data: { periodo, libro: 'todos' } }).then(
        (respuesta) => {
          if (respuesta.ok && respuesta.valor) setAvisos(respuesta.valor)
        },
      )
    }
  }, [pestaña, periodo])

  async function importarArchivo(libro: 'ventas' | 'compras', archivo: File) {
    const texto = await archivo.text()
    const valor = await correr(() =>
      libro === 'ventas'
        ? importarRvieFn({ data: { periodo, texto } })
        : importarRceFn({ data: { periodo, texto } }),
    )
    if (valor === null) return
    mostrar({
      tono: 'exito',
      mensaje: valor.pendiente
        ? 'SUNAT todavía arma el archivo. Consulta el mismo ticket.'
        : `Se cruzaron ${valor.filas} comprobantes. ${valor.avisos.length} avisos.`,
    })
    setAvisos(valor.avisos)
    await cargarLibro(libro)
  }

  async function pedirASunat(libro: 'ventas' | 'compras') {
    const valor = await correr(() =>
      libro === 'ventas'
        ? pedirRvieFn({ data: { periodo } })
        : pedirRceFn({ data: { periodo } }),
    )
    if (valor === null) return
    setTicket(valor.ticket)
    mostrar({
      tono: valor.pendiente ? 'info' : 'exito',
      mensaje: valor.pendiente
        ? 'La propuesta sigue en proceso. Consulta el mismo ticket, sin pedir otro.'
        : `Propuesta importada. ${valor.avisos.length} avisos.`,
    })
    if (!valor.pendiente) setAvisos(valor.avisos)
    await cargarLibro(libro)
  }

  async function consultar(libro: 'ventas' | 'compras') {
    const valor = await correr(() =>
      consultarTicketSireFn({
        data: { periodo, libro: libro === 'ventas' ? 'rvie' : 'rce' },
      }),
    )
    if (valor === null) return
    mostrar({
      tono: valor.pendiente ? 'info' : 'exito',
      mensaje: valor.pendiente
        ? 'SUNAT todavía no terminó ese ticket.'
        : `Ticket listo. ${valor.avisos.length} avisos.`,
    })
    await cargarLibro(libro)
  }

  async function exportar() {
    const valor = await correr(() => exportarRvieFn({ data: { periodo } }))
    if (valor === null) return
    const binario = atob(valor.zipBase64)
    const bytes = new Uint8Array(binario.length)
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
    const url = URL.createObjectURL(
      new Blob([bytes], { type: 'application/zip' }),
    )
    const enlace = document.createElement('a')
    enlace.href = url
    enlace.download = valor.nombre.replace(/\.TXT$/i, '.zip')
    enlace.click()
    URL.revokeObjectURL(url)
    mostrar({
      tono: 'exito',
      mensaje:
        valor.omitidos.length === 0
          ? `ZIP con ${valor.lineas} comprobantes.`
          : `ZIP con ${valor.lineas} comprobantes. ${valor.omitidos.length} sin desglose del emisor, no se incluyeron.`,
    })
  }

  const texto = busqueda.trim().toLowerCase()
  const filasVisibles = filas.filter((fila) =>
    texto === '' ? true : JSON.stringify(fila).toLowerCase().includes(texto),
  )
  const avisosVisibles = avisos.filter((aviso) =>
    texto === ''
      ? true
      : `${aviso.serie} ${aviso.numero} ${aviso.texto}`
          .toLowerCase()
          .includes(texto),
  )

  return (
    <div className="flex min-h-full flex-col gap-3 px-4 py-3">
      <CabeceraAdmin
        titulo="SIRE"
        descripcion="Cruza la propuesta de SUNAT con lo emitido aquí. SuitPay no declara ni sube el registro."
      />
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="tablist"
          aria-label="Secciones SIRE"
          className="flex flex-wrap gap-1"
        >
          {PESTAÑAS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={pestaña === item.id}
              className={`h-9 rounded-full px-3 text-sm font-bold transition-[background-color,color] duration-rapida ease-salida ${
                pestaña === item.id
                  ? 'bg-tinta text-papel'
                  : 'bg-papel text-tinta'
              }`}
              onClick={() => setPestaña(item.id)}
            >
              {item.etiqueta}
            </button>
          ))}
        </div>
        {pestaña !== 'credenciales' ? (
          <>
            <input
              className={control}
              type="month"
              aria-label="Periodo"
              value={periodo}
              onChange={(evento) => setPeriodo(evento.target.value)}
            />
            <input
              className={`${control} min-w-40 flex-1`}
              type="search"
              aria-label="Buscar"
              placeholder="Buscar serie, número o texto"
              value={busqueda}
              onChange={(evento) => setBusqueda(evento.target.value)}
            />
          </>
        ) : null}
      </div>

      <div key={pestaña} className="fila-entrada">
        {pestaña === 'ventas' || pestaña === 'compras' ? (
          <Libro
            libro={pestaña}
            ocupado={ocupado}
            ticket={ticket}
            filas={filasVisibles}
            onArchivo={(archivo) => void importarArchivo(pestaña, archivo)}
            onPedir={() => void pedirASunat(pestaña)}
            onConsultar={() => void consultar(pestaña)}
            onExportar={
              pestaña === 'ventas' ? () => void exportar() : undefined
            }
            onGuardarProveedor={
              pestaña === 'compras'
                ? async (datos) => {
                    const valor = await correr(() =>
                      guardarProveedorSireFn({ data: datos }),
                    )
                    if (valor !== null) {
                      mostrar({ tono: 'exito', mensaje: 'Proveedor guardado.' })
                    }
                  }
                : undefined
            }
          />
        ) : null}
        {pestaña === 'avisos' ? (
          <ListaDeAvisos avisos={avisosVisibles} />
        ) : null}
        {pestaña === 'credenciales' ? (
          <Credenciales
            vista={credenciales}
            ocupado={ocupado}
            onGuardar={async (datos) => {
              const valor = await correr(() =>
                guardarCredencialesSireFn({ data: datos }),
              )
              if (valor === null) return false // pragma: allowlist secret
              setCredenciales(valor)
              mostrar({
                tono: 'exito',
                mensaje:
                  'Credenciales guardadas. El valor no se vuelve a mostrar.',
              })
              return true
            }}
          />
        ) : null}
      </div>
    </div>
  )
}

function Libro({
  libro,
  ocupado,
  ticket,
  filas,
  onArchivo,
  onPedir,
  onConsultar,
  onExportar,
  onGuardarProveedor,
}: {
  libro: 'ventas' | 'compras'
  ocupado: boolean
  ticket: string | null
  filas: readonly Record<string, unknown>[]
  onArchivo: (archivo: File) => void
  onPedir: () => void
  onConsultar: () => void
  onExportar?: () => void
  onGuardarProveedor?: (datos: {
    numeroDocumento: string
    razonSocial: string
    tipoDocumento: '0' | '1' | '4' | '6' | '7'
  }) => Promise<void>
}) {
  return (
    <section
      className="flex flex-col gap-2"
      aria-label={libro === 'ventas' ? 'Ventas' : 'Compras'}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Boton
          className="!h-9 !min-h-9 !px-3 text-sm"
          aria-busy={ocupado}
          disabled={ocupado}
          onClick={onPedir}
        >
          Pedir a SUNAT
        </Boton>
        <label className="inline-flex h-9 cursor-pointer items-center rounded-full border border-borde bg-papel px-3 text-sm font-bold">
          Subir propuesta
          <input
            className="sr-only"
            type="file"
            accept=".txt,.zip,text/plain"
            onChange={(evento) => {
              const archivo = evento.target.files?.[0]
              evento.target.value = ''
              if (archivo) onArchivo(archivo)
            }}
          />
        </label>
        {ticket ? (
          <Boton
            variante="discreto"
            className="!h-9 !min-h-9 !px-3 text-sm"
            aria-busy={ocupado}
            disabled={ocupado}
            onClick={onConsultar}
          >
            Consultar ticket
          </Boton>
        ) : null}
        {onExportar ? (
          <Boton
            variante="secundario"
            className="!h-9 !min-h-9 !px-3 text-sm"
            aria-busy={ocupado}
            disabled={ocupado}
            onClick={onExportar}
          >
            Exportar ZIP
          </Boton>
        ) : null}
        <p className="text-sm text-desvaida">{filas.length} comprobantes</p>
      </div>
      {onGuardarProveedor ? (
        <AltaDeProveedor onGuardar={onGuardarProveedor} ocupado={ocupado} />
      ) : null}
      {filas.length === 0 ? (
        <p className="estado-vacio text-sm text-desvaida">
          No hay propuesta de este periodo.
        </p>
      ) : (
        <ul className="divide-y divide-borde rounded-2xl border border-borde bg-papel">
          {filas.slice(0, 80).map((fila, indice) => (
            <li
              key={`${String(fila['serie'])}-${String(fila['numero'])}-${indice}`}
              className="fila-entrada flex gap-3 px-3 py-1.5 text-sm"
            >
              <span className="w-28 shrink-0 font-bold">
                {String(fila['serie'] ?? '')}-{String(fila['numero'] ?? '')}
              </span>
              <span className="min-w-0 flex-1 truncate text-desvaida">
                {String(fila['nombreCliente'] ?? fila['nombreProveedor'] ?? '')}
              </span>
              <span className="shrink-0 tabular-nums">
                {((Number(fila['totalCentimos']) || 0) / 100).toFixed(2)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function AltaDeProveedor({
  ocupado,
  onGuardar,
}: {
  ocupado: boolean
  onGuardar: (datos: {
    numeroDocumento: string
    razonSocial: string
    tipoDocumento: '0' | '1' | '4' | '6' | '7'
  }) => Promise<void>
}) {
  const [ruc, setRuc] = useState('')
  const [razon, setRazon] = useState('')
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(evento: FormEvent) => {
        evento.preventDefault()
        void onGuardar({
          numeroDocumento: ruc,
          razonSocial: razon,
          tipoDocumento: '6',
        }).then(() => {
          setRuc('')
          setRazon('')
        })
      }}
    >
      <input
        className={`${control} w-36`}
        inputMode="numeric"
        aria-label="RUC del proveedor"
        placeholder="RUC"
        value={ruc}
        onChange={(e) => setRuc(e.target.value)}
      />
      <input
        className={`${control} min-w-40 flex-1`}
        aria-label="Razón social del proveedor"
        placeholder="Razón social"
        value={razon}
        onChange={(e) => setRazon(e.target.value)}
      />
      <Boton
        type="submit"
        className="!h-9 !min-h-9 !px-3 text-sm"
        aria-busy={ocupado}
        disabled={ocupado}
      >
        Guardar proveedor
      </Boton>
    </form>
  )
}

function ListaDeAvisos({ avisos }: { avisos: readonly AvisoDeCruce[] }) {
  if (avisos.length === 0) {
    return (
      <p className="estado-vacio text-sm text-desvaida">
        No hay diferencias en este periodo.
      </p>
    )
  }
  return (
    <ul className="flex flex-col gap-1" aria-label="Avisos del cruce">
      {avisos.map((aviso, indice) => (
        <li
          key={`${aviso.codigo}-${aviso.serie}-${aviso.numero}-${indice}`}
          className="fila-entrada rounded-xl border border-borde bg-papel px-3 py-1.5 text-sm text-tinta"
        >
          <span className="font-bold">
            {aviso.libro === 'rvie' ? 'Ventas' : 'Compras'}{' '}
          </span>
          {aviso.texto}
        </li>
      ))}
    </ul>
  )
}

function Credenciales({
  vista,
  ocupado,
  onGuardar,
}: {
  vista: VistaDeCredenciales | null
  ocupado: boolean
  onGuardar: (datos: {
    usuarioSol: string
    claveSol: string
    clientId: string
    clientSecret: string
  }) => Promise<boolean>
}) {
  const [usuarioSol, setUsuarioSol] = useState('')
  const [claveSol, setClaveSol] = useState('')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')

  return (
    <section
      className="flex max-w-xl flex-col gap-2"
      aria-label="Credenciales SOL"
    >
      <p className="text-sm">
        {vista === null
          ? 'Leyendo el registro de empresa…'
          : `${vista.razonSocial} · RUC ${vista.ruc} · versión ${vista.versionEmpresa}`}
      </p>
      <p className="text-sm text-desvaida" data-testid="estado-credenciales">
        {vista?.configurada
          ? `Configurada. Actualizada ${vista.actualizadaEn ?? ''}.`
          : 'Sin credenciales.'}
      </p>
      <p className="text-sm text-desvaida">
        En SOL, la URI es «MIGE RCE y RVIE - SIRE» y el alcance es Desktop. La
        primera Clave SOL real exige confirmar la región del secreto
        SUITPAY_SOL_SIRE (fuera de Perú es un flujo transfronterizo, Ley 29733)
        y que los Data Access audit logs de Secret Manager estén activos.
        SuitPay no crea ese secreto.
      </p>
      <form
        className="flex flex-col gap-2"
        autoComplete="off"
        onSubmit={(evento: FormEvent) => {
          evento.preventDefault()
          void onGuardar({ usuarioSol, claveSol, clientId, clientSecret }).then(
            (guardo) => {
              if (!guardo) return
              setUsuarioSol('')
              setClaveSol('')
              setClientId('')
              setClientSecret('')
            },
          )
        }}
      >
        <input
          className={control}
          aria-label="Usuario SOL"
          autoComplete="off"
          value={usuarioSol}
          onChange={(e) => setUsuarioSol(e.target.value)}
          placeholder="Usuario SOL"
        />
        <input
          className={control}
          aria-label="Clave SOL"
          type="password"
          autoComplete="off"
          value={claveSol}
          onChange={(e) => setClaveSol(e.target.value)}
          placeholder="Clave SOL"
        />
        <input
          className={control}
          aria-label="Client id"
          autoComplete="off"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          placeholder="client_id"
        />
        <input
          className={control}
          aria-label="Client secret"
          type="password"
          autoComplete="off"
          value={clientSecret}
          onChange={(e) => setClientSecret(e.target.value)}
          placeholder="client_secret"
        />
        <Boton
          type="submit"
          className="!h-9 !min-h-9 !px-3 text-sm self-start"
          aria-busy={ocupado}
          disabled={ocupado}
        >
          {vista?.configurada ? 'Reemplazar' : 'Guardar'}
        </Boton>
      </form>
    </section>
  )
}
