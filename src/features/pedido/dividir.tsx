import { useEffect, useMemo, useState } from 'react'
import { repartirCantidades } from '../../domain/pedido/partir.ts'
import type {
  ErrorDePartir,
  RepartoDeLinea,
} from '../../domain/pedido/partir.ts'
import {
  calcularTotal,
  formatearImporte,
} from '../../domain/totales/calculo.ts'
import type { LineaDePedido } from '../../domain/totales/calculo.ts'
import { Campo, Boton } from '../../ui/componentes/primitivas.tsx'
import type { MotivoDeNoPartir } from './almacen.ts'
import { usarPedido } from './almacen.ts'

/**
 * Modo para partir el pedido en curso entre los dos workspaces del mostrador.
 *
 * Vive fuera de `PieTotal`: el pie sigue siendo el total que se va a cobrar,
 * y aquí se elige qué porción se queda. Confirmar es un solo gesto; cancelar
 * no llama al almacén.
 */

type Decision =
  | { readonly tipo: 'se_queda' }
  | { readonly tipo: 'se_va' }
  | { readonly tipo: 'partir'; readonly texto: string }

const OPCIONES = [
  { tipo: 'se_queda', etiqueta: 'Se queda' },
  { tipo: 'se_va', etiqueta: 'Se va' },
  { tipo: 'partir', etiqueta: 'Partir' },
] as const

function textoDeMotivo(motivo: MotivoDeNoPartir): string {
  switch (motivo) {
    case 'destino_ocupado':
      return 'El otro workspace ya tiene líneas. Vacía ese pedido antes de dividir.'
    case 'pedido_de_vecino':
      return 'No se puede dividir un pedido que viene de un vecino.'
    case 'captura_en_revision':
      return 'Hay una captura en revisión en este workspace. Termínala o descártala antes de dividir.'
    case 'mitad_vacia':
      return 'Las dos partes tienen que quedarse con algo. Elige qué se queda y qué se va.'
    case 'cantidad_invalida':
      return 'La cantidad que se queda tiene que ser mayor que cero y menor que la de la línea.'
    case 'reparto_invalido':
      return 'No se pudo dividir el pedido. Revisa las cantidades.'
  }
}

function motivoDeError(tipo: ErrorDePartir['tipo']): MotivoDeNoPartir {
  if (tipo === 'mitad_vacia') return 'mitad_vacia'
  if (tipo === 'cantidad_invalida') return 'cantidad_invalida'
  return 'reparto_invalido'
}

function cantidadTecleada(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.')
  if (limpio === '') return null
  const numero = Number(limpio)
  if (!Number.isFinite(numero)) return null
  return numero
}

function armarReparto(
  lineas: readonly LineaDePedido[],
  decisiones: Readonly<Record<string, Decision>>,
): RepartoDeLinea[] | null {
  const reparto: RepartoDeLinea[] = []
  for (const linea of lineas) {
    const decision = decisiones[linea.codigo] ?? { tipo: 'se_queda' }
    if (decision.tipo === 'se_queda') {
      reparto.push({ codigo: linea.codigo, seQueda: linea.cantidad })
      continue
    }
    if (decision.tipo === 'se_va') {
      reparto.push({ codigo: linea.codigo, seQueda: 0 })
      continue
    }
    const cantidad = cantidadTecleada(decision.texto)
    if (cantidad === null) return null
    reparto.push({ codigo: linea.codigo, seQueda: cantidad })
  }
  return reparto
}

export function DividirPedido({
  lineas,
  abierto,
  onAbierto,
}: {
  readonly lineas: readonly LineaDePedido[]
  readonly abierto: boolean
  readonly onAbierto: (abierto: boolean) => void
}) {
  const [aviso, setAviso] = useState<string | null>(null)
  const [decisiones, setDecisiones] = useState<Record<string, Decision>>({})
  const slotActivo = usarPedido((estado) => estado.slotActivo)

  useEffect(() => {
    setAviso(null)
    setDecisiones({})
    onAbierto(false)
  }, [slotActivo, onAbierto])

  const reparto = useMemo(
    () => armarReparto(lineas, decisiones),
    [lineas, decisiones],
  )
  const vista = reparto === null ? null : repartirCantidades(lineas, reparto)
  const totalPropio = vista?.ok === true ? calcularTotal(vista.propias) : null
  const totalAjeno = vista?.ok === true ? calcularTotal(vista.ajenas) : null

  function fijar(codigo: string, decision: Decision): void {
    setDecisiones((previo) => ({ ...previo, [codigo]: decision }))
  }

  function abrir(): void {
    const impedimento = usarPedido.getState().impedimentoParaPartir()
    if (impedimento !== null) {
      setAviso(textoDeMotivo(impedimento))
      onAbierto(false)
      return
    }
    if (lineas.length === 0) {
      setAviso(textoDeMotivo('mitad_vacia'))
      onAbierto(false)
      return
    }
    setAviso(null)
    setDecisiones({})
    onAbierto(true)
  }

  function cancelar(): void {
    setDecisiones({})
    onAbierto(false)
  }

  function confirmar(): void {
    if (reparto === null) {
      setAviso(textoDeMotivo('cantidad_invalida'))
      return
    }
    const calculado = repartirCantidades(lineas, reparto)
    if (!calculado.ok) {
      setAviso(textoDeMotivo(motivoDeError(calculado.error.tipo)))
      return
    }
    if (calculado.propias.length === 0 || calculado.ajenas.length === 0) {
      setAviso(textoDeMotivo('mitad_vacia'))
      return
    }
    const resultado = usarPedido.getState().partirHaciaElOtroSlot(reparto)
    if (!resultado.ok) {
      setAviso(textoDeMotivo(resultado.motivo))
      return
    }
    setAviso(
      `Pedido dividido. Este workspace se queda con ${formatearImporte(resultado.totalPropio)}. El otro abre con ${formatearImporte(resultado.totalAjeno)}, como nota de venta.`,
    )
    setDecisiones({})
    onAbierto(false)
  }

  return (
    <section
      aria-label="Dividir pedido"
      className="border-b border-borde bg-papel"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-papel px-3 py-2 md:px-4">
        <p className="min-w-0 text-cuerpo text-desvaida">
          Parte líneas enteras o una cantidad hacia el otro workspace.
        </p>
        <Boton
          variante="secundario"
          data-testid="dividir-pedido"
          onClick={abrir}
        >
          Dividir
        </Boton>
      </div>

      {aviso !== null ? (
        <p
          role="status"
          className="px-3 pb-2 text-cuerpo font-bold text-tinta md:px-4"
        >
          {aviso}
        </p>
      ) : null}

      <div
        className="grid transition-[grid-template-rows] duration-media ease-salida motion-reduce:transition-none"
        style={{ gridTemplateRows: abierto ? '1fr' : '0fr' }}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-col gap-3 px-3 pb-3 md:px-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <p className="text-cuerpo text-tinta">
                Se queda{' '}
                <span
                  aria-label="Total que se queda"
                  className="font-mono tabular-nums font-bold"
                >
                  {totalPropio === null ? '—' : formatearImporte(totalPropio)}
                </span>
              </p>
              <p className="text-cuerpo text-tinta">
                Se va{' '}
                <span
                  aria-label="Total que se va"
                  className="font-mono tabular-nums font-bold"
                >
                  {totalAjeno === null ? '—' : formatearImporte(totalAjeno)}
                </span>
              </p>
            </div>

            <ul className="flex flex-col gap-3">
              {lineas.map((linea, indice) => {
                const decision = decisiones[linea.codigo] ?? {
                  tipo: 'se_queda' as const,
                }
                const nombre = `reparto-${indice}`
                return (
                  <li
                    key={linea.codigo}
                    className="rounded-2xl border border-borde bg-mesa p-3"
                  >
                    <fieldset aria-label={`Reparto de ${linea.descripcion}`}>
                      <legend className="mb-2 text-cuerpo font-bold text-tinta">
                        {linea.descripcion}
                      </legend>
                      <div className="flex flex-wrap gap-2">
                        {OPCIONES.map((opcion) => {
                          const activa = decision.tipo === opcion.tipo
                          return (
                            <label
                              key={opcion.tipo}
                              className={[
                                'inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 font-bold',
                                'transition-[color,background-color,border-color] duration-rapida ease-salida',
                                'focus-within:border-tinta focus-within:ring-2 focus-within:ring-tinta/10',
                                activa
                                  ? 'border-tinta bg-tinta text-papel'
                                  : 'border-borde bg-papel text-tinta',
                              ].join(' ')}
                            >
                              <input
                                type="radio"
                                className="sr-only"
                                name={nombre}
                                checked={activa}
                                onChange={() => {
                                  fijar(
                                    linea.codigo,
                                    opcion.tipo === 'partir'
                                      ? { tipo: 'partir', texto: '' }
                                      : { tipo: opcion.tipo },
                                  )
                                }}
                              />
                              {opcion.etiqueta}
                            </label>
                          )
                        })}
                      </div>
                    </fieldset>
                    <div
                      className="grid transition-[grid-template-rows] duration-media ease-salida motion-reduce:transition-none"
                      style={{
                        gridTemplateRows:
                          decision.tipo === 'partir' ? '1fr' : '0fr',
                      }}
                    >
                      <div className="min-h-0 overflow-hidden">
                        {decision.tipo === 'partir' ? (
                          <div className="pt-3">
                            <Campo
                              aria-label={`Cantidad que se queda de ${linea.descripcion}`}
                              value={decision.texto}
                              inputMode="decimal"
                              numerico
                              variante="en-linea"
                              onChange={(evento) => {
                                fijar(linea.codigo, {
                                  tipo: 'partir',
                                  texto: evento.target.value,
                                })
                              }}
                            />
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>

            <div className="flex flex-wrap gap-2">
              <Boton
                variante="principal"
                data-testid="confirmar-division"
                onClick={confirmar}
              >
                Confirmar división
              </Boton>
              <Boton
                variante="secundario"
                data-testid="cancelar-division"
                onClick={cancelar}
              >
                Cancelar
              </Boton>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
