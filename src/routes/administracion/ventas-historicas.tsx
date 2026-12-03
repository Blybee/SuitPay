import { createFileRoute } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { formatearImporte } from '../../domain/totales/calculo.ts'
import type { MontosHistoricos } from '../../domain/ventas-historicas/tipos.ts'
import { montosCero } from '../../domain/ventas-historicas/montos.ts'
import { CabeceraAdmin } from '../../features/administracion/cabecera-admin.tsx'
import { ListaDeComprobantes } from '../../features/ventas-historicas/lista.tsx'
import {
  confirmarVentasHistoricasFn,
  consultarMesHistoricoFn,
  consultarResumenesHistoricosFn,
  previsualizarVentasHistoricasFn,
} from '../../features/ventas-historicas/ventas-historicas.funciones.ts'
import type {
  MesConsultado,
  ResumenDeAnio,
  VistaDeCuadre,
} from '../../features/ventas-historicas/ventas-historicas.funciones.ts'
import { mostrarNotificacion } from '../../features/notificaciones/almacen.ts'
import { GuardaSesion } from '../../features/sesion/GuardaSesion.tsx'
import { usarSesion } from '../../features/sesion/almacen.ts'
import { Boton } from '../../ui/componentes/primitivas.tsx'
import {
  ZonaDeCarga,
  clasificarArchivo,
} from '../../ui/componentes/ZonaDeCarga.tsx'
import type {
  ArchivoElegido,
  EstadoDeCarga,
} from '../../ui/componentes/ZonaDeCarga.tsx'

export const Route = createFileRoute('/administracion/ventas-historicas')({
  component: () => (
    <GuardaSesion roles={['administrador', 'jefe']}>
      <PantallaVentasHistoricas />
    </GuardaSesion>
  ),
})

type LocalConsulta = 'lampa' | 'paruro'

function aBase64(archivo: File): Promise<string> {
  return archivo.arrayBuffer().then((buffer) => {
    const bytes = new Uint8Array(buffer)
    let binario = ''
    const paso = 8192
    for (let inicio = 0; inicio < bytes.length; inicio += paso) {
      binario += String.fromCharCode(...bytes.subarray(inicio, inicio + paso))
    }
    return btoa(binario)
  })
}

function celdas(montos: MontosHistoricos): readonly number[] {
  return [
    montos.nacional.valor,
    montos.nacional.igv,
    montos.nacional.total,
    montos.extranjera.valor,
    montos.extranjera.igv,
    montos.extranjera.total,
  ]
}

function PantallaVentasHistoricas() {
  const rol = usarSesion((estado) => estado.rol)
  const puedeImportar = rol === 'administrador'
  const [archivo, setArchivo] = useState<ArchivoElegido | null>(null)
  const [pdfBase64, setPdfBase64] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<'leyendo' | 'guardando' | null>(null)
  const [vista, setVista] = useState<VistaDeCuadre | null>(null)
  const [localConsulta, setLocalConsulta] = useState<LocalConsulta>('lampa')
  const [resumenes, setResumenes] = useState<readonly ResumenDeAnio[]>([])
  const [anio, setAnio] = useState<number | null>(null)
  const [periodoAbierto, setPeriodoAbierto] = useState<string | null>(null)
  const [mes, setMes] = useState<MesConsultado | null>(null)
  const [cargandoMes, setCargandoMes] = useState(false) // pragma: allowlist secret
  const [generacion, setGeneracion] = useState(0)

  useEffect(() => {
    let vivo = true
    void consultarResumenesHistoricosFn({
      data: { local: localConsulta },
    })
      .then((respuesta) => {
        if (!vivo) return
        const lista = respuesta.ok ? (respuesta.resumenes ?? []) : []
        setResumenes(lista)
        setAnio((actual) =>
          lista.some((resumen) => resumen.anio === actual)
            ? actual
            : (lista[0]?.anio ?? null),
        )
      })
      .catch(() => {
        if (vivo) setResumenes([])
      })
    return () => {
      vivo = false // pragma: allowlist secret
    }
  }, [localConsulta, generacion])

  const resumen = resumenes.find((candidato) => candidato.anio === anio) ?? null

  async function alElegir(elegido: File): Promise<void> {
    const clase = clasificarArchivo(elegido)
    if (clase !== 'pdf') {
      mostrarNotificacion({
        tono: 'error',
        mensaje: 'El resumen histórico tiene que ser un PDF.',
      })
      return
    }
    setArchivo({ nombre: elegido.name, bytes: elegido.size, clase })
    setOcupado('leyendo')
    setVista(null)
    try {
      const codificado = await aBase64(elegido)
      setPdfBase64(codificado)
      const respuesta = await previsualizarVentasHistoricasFn({
        data: { pdfBase64: codificado },
      })
      if (!respuesta.ok || respuesta.vista === undefined) {
        mostrarNotificacion({
          tono: 'error',
          mensaje:
            respuesta.error?.mensaje ??
            'No se pudo leer el PDF. Revisa que sea el resumen de ventas.',
        })
        return
      }
      setVista(respuesta.vista)
      if (
        respuesta.vista.localDelArchivo === 'lampa' ||
        respuesta.vista.localDelArchivo === 'paruro'
      ) {
        setLocalConsulta(respuesta.vista.localDelArchivo)
      }
    } finally {
      setOcupado(null)
    }
  }

  async function guardar(): Promise<void> {
    if (pdfBase64 === null || vista === null || !vista.cuadra) return
    setOcupado('guardando')
    try {
      const respuesta = await confirmarVentasHistoricasFn({
        data: { pdfBase64 },
      })
      if (!respuesta.ok) {
        mostrarNotificacion({
          tono: 'error',
          mensaje: respuesta.error?.mensaje ?? 'No se guardó el histórico.',
        })
        return
      }
      mostrarNotificacion({
        tono: 'exito',
        mensaje: `Quedaron ${respuesta.resultado?.filas ?? 0} comprobantes, por mes y local.`,
      })
      setGeneracion((valor) => valor + 1)
    } finally {
      setOcupado(null)
    }
  }

  async function abrirMes(periodo: string): Promise<void> {
    if (periodoAbierto === periodo) {
      setPeriodoAbierto(null)
      return
    }
    setPeriodoAbierto(periodo)
    setMes(null)
    setCargandoMes(true)
    try {
      const respuesta = await consultarMesHistoricoFn({
        data: { local: localConsulta, periodo },
      })
      if (
        !respuesta.ok ||
        respuesta.mes === undefined ||
        respuesta.mes === null
      ) {
        mostrarNotificacion({
          tono: 'error',
          mensaje: respuesta.error?.mensaje ?? 'No se pudo abrir ese mes.',
        })
        return
      }
      setMes(respuesta.mes)
    } catch {
      mostrarNotificacion({
        tono: 'error',
        mensaje: 'No se pudo abrir ese mes.',
      })
    } finally {
      setCargandoMes(false) // pragma: allowlist secret
    }
  }

  const estadoCarga: EstadoDeCarga =
    ocupado === 'leyendo' ? 'procesando' : archivo === null ? 'vacio' : 'listo'

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-8">
      <CabeceraAdmin
        titulo="Ventas históricas"
        descripcion="Resúmenes del sistema anterior, por local y mes. No se mezclan con lo que emite SuitPay."
      />

      {puedeImportar ? (
        <section className="flex flex-col gap-4" aria-label="Importar PDF">
          <ZonaDeCarga
            etiqueta="PDF de ventas históricas"
            titulo="Subir resumen"
            nota="El local sale de la serie y del título del archivo, no de la dirección del membrete."
            archivo={archivo}
            estado={estadoCarga}
            mensaje={ocupado === 'leyendo' ? 'Leyendo el PDF…' : null}
            deshabilitado={ocupado !== null}
            aceptados={['pdf']}
            accept="application/pdf,.pdf"
            onArchivo={(elegido) => void alElegir(elegido)}
            onQuitar={() => {
              setArchivo(null)
              setPdfBase64(null)
              setVista(null)
            }}
          />
          <div
            className="grid transition-[grid-template-rows] duration-media ease-salida motion-reduce:transition-none"
            style={{ gridTemplateRows: vista === null ? '0fr' : '1fr' }}
          >
            <div className="min-h-0 overflow-hidden">
              {vista !== null ? (
                <CuadroDeVista
                  vista={vista}
                  guardando={ocupado === 'guardando'}
                  onGuardar={() => void guardar()}
                />
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      <section className="flex flex-col gap-4" aria-label="Consulta">
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-etiqueta text-desvaida">
            Local
            <select
              className="h-11 rounded-full border border-borde bg-papel px-4 text-cuerpo text-tinta"
              value={localConsulta}
              onChange={(evento) => {
                setLocalConsulta(
                  evento.target.value === 'paruro' ? 'paruro' : 'lampa',
                )
                setPeriodoAbierto(null)
                setMes(null)
              }}
            >
              <option value="lampa">Lampa</option>
              <option value="paruro">Paruro</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-etiqueta text-desvaida">
            Año
            <select
              className="h-11 rounded-full border border-borde bg-papel px-4 text-cuerpo text-tinta"
              value={anio ?? ''}
              onChange={(evento) => {
                setAnio(Number(evento.target.value))
                setPeriodoAbierto(null)
                setMes(null)
              }}
            >
              {resumenes.length === 0 ? (
                <option value="">Sin datos</option>
              ) : null}
              {resumenes.map((candidato) => (
                <option key={candidato.anio} value={candidato.anio}>
                  {candidato.anio}
                </option>
              ))}
            </select>
          </label>
        </div>

        {resumen === null ? (
          <p className="text-cuerpo text-desvaida">
            Todavía no hay ventas históricas de este local.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="font-mono text-cuerpo">
              Total {resumen.anio}:{' '}
              {formatearImporte(resumen.general.nacional.total)} nacional
            </p>
            <ul className="flex flex-col gap-2">
              {resumen.meses.map((entrada) => {
                const abierto = periodoAbierto === entrada.periodo
                return (
                  <li
                    key={entrada.periodo}
                    className="rounded-2xl border border-borde bg-papel"
                  >
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                      aria-expanded={abierto}
                      onClick={() => void abrirMes(entrada.periodo)}
                    >
                      <span className="font-mono">{entrada.periodo}</span>
                      <span className="font-mono text-desvaida">
                        {formatearImporte(
                          entrada.totales.general.nacional.total,
                        )}
                      </span>
                    </button>
                    <div
                      className="grid transition-[grid-template-rows] duration-media ease-salida motion-reduce:transition-none"
                      style={{ gridTemplateRows: abierto ? '1fr' : '0fr' }}
                    >
                      <div className="min-h-0 overflow-hidden px-4 pb-4">
                        <ul className="mb-2 flex flex-col gap-1">
                          {entrada.totales.porTipo.map((renglon) => (
                            <li
                              key={renglon.tipo}
                              className="flex justify-between gap-3 font-mono text-etiqueta text-desvaida"
                            >
                              <span>{renglon.tipo}</span>
                              <span>
                                {formatearImporte(
                                  renglon.montos.nacional.total,
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {cargandoMes && abierto ? (
                          <Loader2
                            className="size-5 animate-spin"
                            aria-hidden
                          />
                        ) : null}
                        {abierto && mes?.periodo === entrada.periodo ? (
                          <ListaDeComprobantes
                            comprobantes={mes.comprobantes}
                          />
                        ) : null}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </section>
    </div>
  )
}

function CuadroDeVista({
  vista,
  guardando,
  onGuardar,
}: {
  readonly vista: VistaDeCuadre
  readonly guardando: boolean
  readonly onGuardar: () => void
}) {
  const filas = [
    ...vista.impreso.porTipo.map((renglon) => ({
      etiqueta: renglon.tipo,
      impreso: renglon.montos,
      calculado:
        vista.calculado.porTipo.find(
          (candidato) => candidato.tipo === renglon.tipo,
        )?.montos ?? montosCero(),
    })),
    {
      etiqueta: 'TOTAL GENERAL',
      impreso: vista.impreso.general,
      calculado: vista.calculado.general,
    },
    {
      etiqueta: 'Suma de meses',
      impreso: vista.impreso.general,
      calculado: vista.sumaMeses,
    },
  ]

  return (
    <div
      className="flex flex-col gap-4 pt-2"
      data-testid="cuadre-ventas-historicas"
    >
      <p className="text-cuerpo">
        {vista.cuadra
          ? `Cuadra con el PDF. ${vista.diferencias.length} diferencias.`
          : `No cuadra. ${vista.diferencias.length} diferencias. No se guardará.`}
      </p>
      <p className="font-mono text-etiqueta text-desvaida">
        Mes más grande: {vista.idMesMasGrande ?? '—'} ·{' '}
        {vista.bytesMesMasGrande} bytes
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[48rem] border-collapse text-left text-etiqueta">
          <thead>
            <tr className="text-desvaida">
              <th className="py-2 pr-3 font-normal">Tipo</th>
              <th className="py-2 pr-3 font-normal">Origen</th>
              <th className="py-2 pr-3 font-normal">Valor N</th>
              <th className="py-2 pr-3 font-normal">IGV N</th>
              <th className="py-2 pr-3 font-normal">Total N</th>
              <th className="py-2 pr-3 font-normal">Valor E</th>
              <th className="py-2 pr-3 font-normal">IGV E</th>
              <th className="py-2 font-normal">Total E</th>
            </tr>
          </thead>
          <tbody>
            {filas.flatMap((fila) =>
              (['impreso', 'calculado'] as const).map((origen) => (
                <tr
                  key={`${fila.etiqueta}-${origen}`}
                  className="border-t border-borde"
                >
                  <th className="py-2 pr-3 font-mono font-normal">
                    {fila.etiqueta}
                  </th>
                  <td className="py-2 pr-3 text-desvaida">{origen}</td>
                  {celdas(
                    origen === 'impreso' ? fila.impreso : fila.calculado,
                  ).map((centimos, indice) => (
                    <td key={indice} className="py-2 pr-3 font-mono">
                      {formatearImporte(centimos)}
                    </td>
                  ))}
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
      <Boton
        variante="principal"
        onClick={onGuardar}
        disabled={!vista.cuadra || guardando}
        aria-busy={guardando || undefined}
      >
        {guardando ? (
          <Loader2 className="size-5 animate-spin" aria-hidden />
        ) : null}
        {guardando ? 'Guardando…' : 'Guardar histórico'}
      </Boton>
    </div>
  )
}
