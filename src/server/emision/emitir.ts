import {
  calcularLineas,
  calcularTotal,
  pedidoEsEmitible,
  pisoDesdeMayorista,
  precioEstaBajoElPiso,
} from '../../domain/totales/calculo.ts'
import type { Centimos } from '../../domain/totales/calculo.ts'
import { motivoDeRucParaFactura } from '../../domain/documentos/ruc-de-factura.ts'
import { evaluarIdentificacionDelComprador } from '../../domain/documentos/umbral.ts'
import { esLocal } from '../../domain/locales/mapa.ts'
import type { Local } from '../../domain/locales/mapa.ts'
import { REGLAS } from '../../domain/documentos/tipos.ts'
import type { TipoDeDocumento } from '../../domain/documentos/tipos.ts'
import { fallar } from '../errores.ts'
import { obligaAReconciliar } from '../proveedor/interfaz.ts'
import type { ProveedorDeEmision } from '../proveedor/interfaz.ts'
import type {
  AlmacenDeEmision,
  Comprobante,
  Cotizacion,
  DatosDelProveedor,
  IntentoDeEmision,
  LineaDelComprobante,
} from './almacen.ts'
import { idDeSerieConfirmada } from './almacen.ts'
import {
  estadoSegunFallo,
  estadoSegunProveedor,
  exigirTransicion,
  sePuedeInvocarEmision,
  ventaEstaCerrada,
} from './estados.ts'
import { reclamarCorrelativo, necesitaCorrelativo } from './series.ts'
import type { AlmacenDeInventario } from '../inventario/almacen.ts'
import { intentarTrasVenta } from '../inventario/aplicar.ts'

/**
 * `emitirComprobante`: el único camino por el que nace un comprobante.
 *
 * ## El orden de los pasos ES la garantía
 *
 * Esto no es una lista de tareas intercambiables. El orden es lo que hace
 * imposible el comprobante duplicado, y cada paso está donde está por una razón:
 *
 * 1. **Validar y recalcular.** El total lo decide el servidor. Un cliente puede
 *    estar en una pestaña vieja, con un catálogo de la semana pasada o con el
 *    reloj mal.
 * 2. **Comprobar el umbral.** Antes de tocar la serie, porque es un rechazo que
 *    el vendedor puede resolver pidiendo el documento al cliente, y sería absurdo
 *    quemar un correlativo por ello.
 * 3. **Transacción**: buscar la clave; si el comprobante ya existe y no está
 *    `pendiente`, devolver su estado sin emitir; si está `pendiente`, permitir
 *    reintento manual; si no existe, consumir el correlativo y crear en
 *    `reclamado`.
 * 4. **Solo entonces**, invocar al proveedor.
 * 5. Actualizar el estado y anotar el intento en la traza.
 *
 * La pieza crítica es que **el documento existe antes de la llamada de red**. Si
 * se creara después, una llamada que se corta dejaría el sistema sin rastro de que
 * se intentó emitir, y el reintento inevitable produciría el duplicado. Creándolo
 * antes, cualquier reintento con la misma clave encuentra el documento y se
 * detiene.
 *
 * Y al proveedor se le llama **fuera** de la transacción. Mantenerla abierta
 * durante una llamada de red la haría durar segundos y bloquearía la serie del
 * vendedor mientras tanto.
 */

export interface LineaPedida {
  readonly codigo: string
  readonly descripcion: string
  readonly unidad: string
  readonly cantidad: number
  readonly precio: Centimos
}

export interface PeticionDeEmitir {
  readonly claveIdempotencia: string
  readonly tipoDocumento: TipoDeDocumento
  readonly cliente: {
    readonly tipoDocumento: string
    readonly numeroDocumento: string
    readonly denominacion: string
    readonly direccion?: string
  } | null
  readonly lineas: readonly LineaPedida[]
  readonly condicionPago: {
    readonly tipo: 'contado' | 'credito'
    readonly fechaVencimiento?: string
  }
  readonly medioPago: {
    readonly medio: string
    readonly montoRecibido: Centimos
  } | null
  readonly cotizacionId: string | null
  readonly capturaId: string | null
  /**
   * Generación del pedido de vecino capturada al convertir. Nulo en cotización
   * general, venta suelta o conversión desde deudas.
   */
  readonly generacionPedido: number | null
  /**
   * Días de deuda a consumir. Si hay elementos, no se vacía el pedido vivo.
   */
  readonly fechasDeuda:
    | readonly {
        readonly fecha: string
        readonly generacion: number
      }[]
    | null
  /** El total que calculó el cliente. Solo para comparar; manda el servidor. */
  readonly totalDeclarado?: Centimos
}

export interface RespuestaDeEmitir {
  readonly comprobanteId: string
  readonly estado: Comprobante['estado']
  readonly serie: string
  readonly numero: number | null
  readonly total: Centimos
  readonly archivos: {
    readonly pdf: string | null
    readonly xml: string | null
    readonly cdr: string | null
  }
  /**
   * Verdadero cuando la llamada fue un reintento que no emitió nada nuevo. Es lo
   * que permite a la interfaz decir "ya estaba emitido" en lugar de "emitido",
   * que no es lo mismo para quien está cobrando.
   */
  readonly yaExistia: boolean
  /** El total recalculado difería del declarado por el cliente. */
  readonly totalCorregido: boolean
}

export interface ContextoDeEmision {
  readonly almacen: AlmacenDeEmision
  readonly proveedor: ProveedorDeEmision
  readonly vendedorId: string
  /** Umbral leído de `config/parametros`, nunca de una constante. */
  readonly umbralIdentificacion: Centimos
  readonly formatoImpresion: 'a4' | 'rollo'
  /**
   * Precios mayoristas vigentes (código → céntimos). Si viene, ninguna línea
   * puede negociarse por debajo del 70 % de ese valor (tope 30 %). Ausente =
   * sin piso (pruebas / catálogo vacío).
   */
  readonly precioCatalogoPorCodigo?: ReadonlyMap<string, Centimos>
  readonly inventario?: AlmacenDeInventario
  /** Inyectable para que las pruebas fijen el momento. */
  readonly ahora?: () => Date
  /**
   * Local del emisor. Solo la nota de venta lo usa para elegir NVL o NVP.
   * Ausente: el correlativo compartido (historial y mostrador de pruebas).
   */
  readonly local?: Local | null
}

export async function emitirComprobante(
  contexto: ContextoDeEmision,
  peticion: PeticionDeEmitir,
): Promise<RespuestaDeEmitir> {
  const ahora = contexto.ahora ?? (() => new Date())

  // --- Paso 1: validar y recalcular ---------------------------------------

  if (peticion.claveIdempotencia.length === 0) {
    fallar('peticion_invalida', { campo: 'claveIdempotencia' })
  }

  if (!pedidoEsEmitible(peticion.lineas)) {
    // Cubre el pedido vacío y la línea con importe no positivo (FR-013).
    fallar(
      peticion.lineas.length === 0
        ? 'peticion_invalida'
        : 'importe_no_positivo',
    )
  }

  const catalogo = contexto.precioCatalogoPorCodigo
  if (catalogo !== undefined) {
    for (const linea of peticion.lineas) {
      const mayorista = catalogo.get(linea.codigo)
      if (
        mayorista !== undefined &&
        precioEstaBajoElPiso(linea.precio, mayorista)
      ) {
        fallar('precio_bajo_catalogo', {
          codigo: linea.codigo,
          precio: linea.precio,
          piso: pisoDesdeMayorista(mayorista),
        })
      }
    }
  }

  const lineasCalculadas = calcularLineas(peticion.lineas)
  const total = calcularTotal(peticion.lineas)
  const totalCorregido =
    peticion.totalDeclarado !== undefined && peticion.totalDeclarado !== total

  // --- Paso 2: umbral de identificación -----------------------------------

  const umbral = evaluarIdentificacionDelComprador(
    peticion.tipoDocumento,
    total,
    peticion.cliente,
    contexto.umbralIdentificacion,
  )
  if (umbral.requiereCliente) {
    fallar('cliente_requerido', {
      motivo: umbral.motivo,
      umbral: umbral.umbral,
      total: umbral.total,
    })
  }

  const motivoRuc = motivoDeRucParaFactura({
    tipo: peticion.tipoDocumento,
    cliente: peticion.cliente,
  })
  if (motivoRuc !== null) {
    fallar('cliente_requerido', { motivo: 'sin_ruc' })
  }

  // --- Paso 3: la transacción ---------------------------------------------

  const reclamo = await reclamarEnTransaccion(contexto, peticion, {
    lineas: lineasCalculadas,
    total,
    momento: ahora(),
  })

  // Comprobante ya existente con la misma clave.
  //
  // Solo `pendiente` autoriza reinvocar al proveedor (decisión 10): consta que
  // no hay documento. `reclamado` NO: es el caso del doble clic / petición en
  // vuelo; reemitir duplicaría. Un `reclamado` huérfano se aclara con
  // `consultarEstadoEmision` (si no existe → `pendiente` → reintento seguro).
  if (reclamo.yaExistia) {
    if (reclamo.comprobante.estado === 'pendiente') {
      return invocarProveedorYRegistrar(contexto, reclamo.comprobante, {
        totalCorregido,
        momento: ahora(),
      })
    }
    return respuestaDe(reclamo.comprobante, { yaExistia: true, totalCorregido })
  }

  // --- Paso 4: el proveedor, fuera de la transacción ----------------------

  return invocarProveedorYRegistrar(contexto, reclamo.comprobante, {
    totalCorregido,
    momento: ahora(),
  })
}

interface Reclamo {
  readonly comprobante: Comprobante
  readonly yaExistia: boolean
}

async function reclamarEnTransaccion(
  contexto: ContextoDeEmision,
  peticion: PeticionDeEmitir,
  datos: {
    lineas: readonly LineaDelComprobante[]
    total: Centimos
    momento: Date
  },
): Promise<Reclamo> {
  return contexto.almacen.enTransaccion(async (transaccion) => {
    // Lo primero, siempre: ¿ya existe esta clave? Es la comprobación que
    // convierte un reintento en una consulta.
    const existente = await transaccion.leerComprobante(
      peticion.claveIdempotencia,
    )
    if (existente !== undefined) {
      return { comprobante: existente, yaExistia: true }
    }

    // Cotización general: borrado duro (FR-019). Vecino vivo: consume
    // generación (FR-035a). Vecino deudas: borra días, no toca el vivo (FR-035g).
    let cotizacionViva: Cotizacion | undefined
    const fechasDeuda = peticion.fechasDeuda ?? []
    const consumeDeudas = fechasDeuda.length > 0
    const deudasLeidas: { fecha: string; total: number }[] = []
    if (peticion.cotizacionId !== null) {
      cotizacionViva = await transaccion.leerCotizacion(peticion.cotizacionId)
      if (
        cotizacionViva === undefined ||
        cotizacionViva.estado !== 'pendiente'
      ) {
        fallar('cotizacion_ya_usada', {
          cotizacionId: peticion.cotizacionId,
        })
      }
      if (cotizacionViva.canal === 'vecino') {
        if (consumeDeudas) {
          for (const cada of fechasDeuda) {
            const dia = await transaccion.leerDeudaDeVecino(
              peticion.cotizacionId,
              cada.fecha,
            )
            if (dia === undefined || dia.generacion !== cada.generacion) {
              fallar('cotizacion_ya_usada', {
                cotizacionId: peticion.cotizacionId,
              })
            }
            deudasLeidas.push({ fecha: cada.fecha, total: dia.total })
          }
        } else {
          const actual = cotizacionViva.generacionPedido ?? 0
          const pedida = peticion.generacionPedido ?? 0
          if (pedida !== actual) {
            fallar('cotizacion_ya_usada', {
              cotizacionId: peticion.cotizacionId,
            })
          }
        }
      } else if (consumeDeudas) {
        fallar('cotizacion_ya_usada', {
          cotizacionId: peticion.cotizacionId,
        })
      }
    }

    const correlativo = necesitaCorrelativo(peticion.tipoDocumento)
      ? await reclamarCorrelativo(
          transaccion,
          contexto.vendedorId,
          peticion.tipoDocumento,
          contexto.local,
        )
      : null

    const comprobante: Comprobante = {
      id: peticion.claveIdempotencia,
      estado: 'reclamado',
      tipoDocumento: peticion.tipoDocumento,
      serie: correlativo?.serie ?? '',
      numero: correlativo?.numero ?? null,
      cliente:
        peticion.cliente === null
          ? null
          : {
              tipoDocumento: peticion.cliente.tipoDocumento,
              numeroDocumento: peticion.cliente.numeroDocumento,
              denominacion: peticion.cliente.denominacion,
              direccion: peticion.cliente.direccion ?? null,
              eventual: peticion.cliente.numeroDocumento === '00000000',
            },
      lineas: datos.lineas,
      total: datos.total,
      condicionPago: {
        tipo: peticion.condicionPago.tipo,
        fechaVencimiento: peticion.condicionPago.fechaVencimiento ?? null,
        estadoCobro:
          peticion.condicionPago.tipo === 'credito' ? 'pendiente' : 'no_aplica',
      },
      medioPago: peticion.medioPago,
      vendedorId: contexto.vendedorId,
      local: esLocal(contexto.local) ? contexto.local : null,
      emitidoEn: datos.momento,
      proveedor: null,
      cotizacionId: peticion.cotizacionId,
      capturaId: peticion.capturaId,
      contacto: null,
      intentos: [],
      anulacion: null,
    }

    transaccion.crearComprobante(comprobante)

    if (peticion.cotizacionId !== null) {
      if (cotizacionViva?.canal === 'vecino') {
        if (consumeDeudas) {
          let aRestar = 0
          for (const cada of deudasLeidas) {
            transaccion.eliminarDeudaDeVecino(peticion.cotizacionId, cada.fecha)
            aRestar += cada.total
          }
          transaccion.actualizarTotalDeudas(
            peticion.cotizacionId,
            Math.max(0, (cotizacionViva.totalDeudas ?? 0) - aRestar),
          )
        } else {
          transaccion.consumirPedidoDeVecino(
            peticion.cotizacionId,
            (cotizacionViva.generacionPedido ?? 0) + 1,
          )
        }
      } else {
        transaccion.eliminarCotizacion(peticion.cotizacionId)
      }
    }

    return { comprobante, yaExistia: false }
  })
}

async function invocarProveedorYRegistrar(
  contexto: ContextoDeEmision,
  comprobante: Comprobante,
  opciones: { totalCorregido: boolean; momento: Date },
): Promise<RespuestaDeEmitir> {
  if (!sePuedeInvocarEmision(comprobante.estado)) {
    // Defensa en profundidad. Si se llega aquí es un error de programación, no
    // una situación del negocio, y es justo el error que produce duplicados.
    fallar('emision_indeterminada')
  }

  // Un documento sin valor tributario no va al proveedor: no existe ante la
  // autoridad. Se cierra aquí mismo.
  if (!REGLAS[comprobante.tipoDocumento].valorTributario) {
    await contexto.almacen.actualizarComprobante(comprobante.id, {
      estado: 'aceptado',
      nuevoIntento: {
        momento: opciones.momento,
        resultado: 'exito',
        razon: 'documento_sin_valor_tributario',
        rastro: null,
      },
    })
    if (comprobante.numero !== null) {
      await contexto.almacen.confirmarCorrelativo(
        idDeSerieConfirmada(
          contexto.vendedorId,
          comprobante.tipoDocumento,
          comprobante.serie,
        ),
        comprobante.numero,
      )
    }
    await intentarTrasVenta(
      contexto.inventario,
      contexto.almacen,
      comprobante.id,
    )
    return respuestaDe(
      { ...comprobante, estado: 'aceptado' },
      { yaExistia: false, totalCorregido: opciones.totalCorregido },
    )
  }

  const resultado = await contexto.proveedor.emitir({
    tipoDocumento: comprobante.tipoDocumento,
    serie: comprobante.serie,
    numero: comprobante.numero,
    cliente:
      comprobante.cliente === null
        ? null
        : {
            tipoDocumento: comprobante.cliente.tipoDocumento,
            numeroDocumento: comprobante.cliente.numeroDocumento,
            denominacion: comprobante.cliente.denominacion,
            direccion: comprobante.cliente.direccion ?? undefined,
            ubigeo: undefined,
            correo: undefined,
          },
    lineas: comprobante.lineas,
    total: comprobante.total,
    condicionPago: {
      tipo: comprobante.condicionPago.tipo,
      fechaVencimiento: comprobante.condicionPago.fechaVencimiento ?? undefined,
    },
    formatoImpresion: contexto.formatoImpresion,
    emitidoEn: comprobante.emitidoEn,
  })

  if (!resultado.ok) {
    const estado = estadoSegunFallo(resultado.fallo.clase)
    exigirTransicion(comprobante.estado, estado)

    const intento: IntentoDeEmision = {
      momento: opciones.momento,
      resultado: resultado.fallo.clase,
      razon: resultado.fallo.razon,
      rastro: resultado.fallo.rastro,
    }

    await contexto.almacen.actualizarComprobante(comprobante.id, {
      estado,
      nuevoIntento: intento,
    })

    // El correlativo consumido NO se devuelve, y por eso no hay ninguna llamada
    // aquí que lo libere. Ver la explicación en series.ts: devolverlo sin saber
    // si el proveedor lo usó es lo que produciría dos documentos con el mismo
    // número.

    if (obligaAReconciliar(resultado.fallo)) {
      // Se lanza con un código que el cliente entiende como "no reintentes".
      fallar('emision_indeterminada', { comprobanteId: comprobante.id })
    }

    if (estado === 'pendiente') {
      fallar('proveedor_no_disponible', { comprobanteId: comprobante.id })
    }

    fallar('emision_rechazada', {
      comprobanteId: comprobante.id,
      razon: resultado.fallo.razon,
    })
  }

  const emitido = resultado.valor
  const estado = estadoSegunProveedor(emitido.estado)
  exigirTransicion(comprobante.estado, estado)

  const datosProveedor: DatosDelProveedor = {
    nombre: contexto.proveedor.nombre,
    referenciaExterna: emitido.referenciaExterna ?? null,
    estadoInformado: emitido.estado,
    pdf: emitido.archivos.pdf ?? null,
    xml: emitido.archivos.xml ?? null,
    cdr: emitido.archivos.cdr ?? null,
  }

  await contexto.almacen.actualizarComprobante(comprobante.id, {
    estado,
    numero: emitido.numero,
    ...(emitido.desglose !== undefined ? { desglose: emitido.desglose } : {}),
    ...(emitido.clienteEnviado
      ? {
          cliente: {
            tipoDocumento: emitido.clienteEnviado.tipoDocumento,
            numeroDocumento: emitido.clienteEnviado.numeroDocumento,
            denominacion: emitido.clienteEnviado.denominacion,
            direccion: null,
            eventual: true,
          },
        }
      : {}),
    proveedor: datosProveedor,
    nuevoIntento: {
      momento: opciones.momento,
      resultado: 'exito',
      razon: null,
      rastro: resultado.valor.rastro,
    },
  })

  // El correlativo se confirma en cuanto consta que el proveedor tiene el
  // documento, sin esperar la constancia de la autoridad. Si se esperase a
  // `aceptado`, todos los números en tránsito quedarían marcados como dudosos.
  if (ventaEstaCerrada(estado) && comprobante.serie !== '') {
    await contexto.almacen.confirmarCorrelativo(
      idDeSerieConfirmada(
        contexto.vendedorId,
        comprobante.tipoDocumento,
        comprobante.serie,
      ),
      emitido.numero,
    )
  }

  await intentarTrasVenta(contexto.inventario, contexto.almacen, comprobante.id)

  return respuestaDe(
    {
      ...comprobante,
      estado,
      numero: emitido.numero,
      proveedor: datosProveedor,
    },
    { yaExistia: false, totalCorregido: opciones.totalCorregido },
  )
}

function respuestaDe(
  comprobante: Comprobante,
  opciones: { yaExistia: boolean; totalCorregido: boolean },
): RespuestaDeEmitir {
  return {
    comprobanteId: comprobante.id,
    estado: comprobante.estado,
    serie: comprobante.serie,
    numero: comprobante.numero,
    total: comprobante.total,
    archivos: {
      pdf: comprobante.proveedor?.pdf ?? null,
      xml: comprobante.proveedor?.xml ?? null,
      cdr: comprobante.proveedor?.cdr ?? null,
    },
    yaExistia: opciones.yaExistia,
    totalCorregido: opciones.totalCorregido,
  }
}
