/**
 * Persistencia del cruce interno. El cliente no escribe `vinculos_cobro`.
 * Proponer deja el vínculo en `propuesto`. Confirmar, rechazar o reasignar
 * exige un actor de caja identificado.
 */

import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import {
  comienzoDelDiaEnLima,
  finExclusivoDelDiaEnLima,
} from '../../domain/anulacion/ventana.ts'
import {
  cobroDesdeSoles,
  confirmarPropuesta,
  instanteDeCobroEnLima,
  proponerCruces,
  reasignarVinculo,
  rechazarPropuesta,
} from '../../domain/conciliacion/cruce-interno.ts'
import type {
  CobroParaCruce,
  PropuestaDeCruce,
  SucursalDeCruce,
  VentaParaCruce,
} from '../../domain/conciliacion/cruce-interno.ts'
import { limaTimeHm } from '../../domain/escaner/fecha-lima.ts'
import { sucursalDeConsultaDePagos } from '../../domain/conciliacion/alcance.ts'
import { esMedioDigitalDeVenta } from '../../domain/conciliacion/medios.ts'
import { esSucursalDeCaja } from '../../domain/escaner/sucursal.ts'
import { esLocal } from '../../domain/locales/mapa.ts'
import type {
  FilaDePagoRecibido,
  ListadoDePagosRecibidos,
} from '../../domain/conciliacion/listado.ts'
import { fallar } from '../errores.ts'
import type { Identidad } from '../auth/verificar.ts'
import { exigirActorDeCaja } from '../escaner/actor.ts'
import type { ActorDeCaja } from '../escaner/actor.ts'
import { bd, COLECCIONES } from '../firebase/admin.ts'

function vinculosCol() {
  return bd().collection(COLECCIONES.vinculosCobro)
}

function aMs(valor: unknown): number | null {
  if (valor instanceof Timestamp) return valor.toMillis()
  if (valor instanceof Date) return valor.getTime()
  return null
}

function estadoVerificacionDe(datos: FirebaseFirestore.DocumentData): string {
  if (datos['manualVerified'] === true) return 'verificado'
  if (datos['yapeVerification'] === 'confirmada') return 'confirmada'
  if (typeof datos['yapeVerification'] === 'string') {
    return datos['yapeVerification']
  }
  return 'pendiente'
}

async function ventasDelDia(
  fecha: string,
  sucursal: SucursalDeCruce | undefined,
): Promise<VentaParaCruce[]> {
  const desde = Timestamp.fromDate(comienzoDelDiaEnLima(fecha))
  const hasta = Timestamp.fromDate(finExclusivoDelDiaEnLima(fecha))
  const instantanea = await bd()
    .collection(COLECCIONES.comprobantes)
    .where('emitidoEn', '>=', desde)
    .where('emitidoEn', '<', hasta)
    .get()

  const ventas: VentaParaCruce[] = []
  for (const doc of instantanea.docs) {
    const datos = doc.data()
    const local = datos['local']
    if (!esLocal(local)) continue
    if (sucursal !== undefined && local !== sucursal) continue
    const medioPago = datos['medioPago']
    const medio =
      medioPago !== null &&
      typeof medioPago === 'object' &&
      typeof (medioPago as { medio?: unknown }).medio === 'string'
        ? (medioPago as { medio: string }).medio
        : ''
    const condicionPago = datos['condicionPago']
    const condicion =
      condicionPago !== null &&
      typeof condicionPago === 'object' &&
      (condicionPago as { tipo?: unknown }).tipo === 'credito'
        ? 'credito'
        : 'contado'
    const emitidoEnMs = aMs(datos['emitidoEn'])
    if (emitidoEnMs === null) continue
    const serie = typeof datos['serie'] === 'string' ? datos['serie'] : ''
    const numero = typeof datos['numero'] === 'number' ? datos['numero'] : null
    ventas.push({
      id: doc.id,
      totalCentimos: typeof datos['total'] === 'number' ? datos['total'] : 0,
      medio,
      sucursal: local,
      emitidoEnMs,
      condicion,
      anulada: datos['estado'] === 'anulado',
      etiqueta:
        numero === null ? doc.id.slice(0, 8) : `${serie}-${String(numero)}`,
    })
  }
  return ventas
}

async function cobrosDelDia(
  fecha: string,
  sucursal: SucursalDeCruce | undefined,
): Promise<
  Array<{
    readonly fila: Omit<FilaDePagoRecibido, 'vinculo'>
    readonly cruce: CobroParaCruce | null
  }>
> {
  let consulta = bd()
    .collection(COLECCIONES.cobrosDelDia)
    .where('paymentDate', '==', fecha)
  if (sucursal !== undefined) {
    consulta = consulta.where('sucursal', '==', sucursal)
  }
  const instantanea = await consulta.get()
  const salida: Array<{
    readonly fila: Omit<FilaDePagoRecibido, 'vinculo'>
    readonly cruce: CobroParaCruce | null
  }> = []

  for (const doc of instantanea.docs) {
    const datos = doc.data()
    if (!esSucursalDeCaja(datos['sucursal'])) continue
    const amount = typeof datos['amount'] === 'number' ? datos['amount'] : 0
    const paymentTime =
      typeof datos['paymentTime'] === 'string' ? datos['paymentTime'] : ''
    const paymentDate =
      typeof datos['paymentDate'] === 'string' ? datos['paymentDate'] : fecha
    const instante =
      instanteDeCobroEnLima(paymentDate, paymentTime) ?? aMs(datos['createdAt'])
    const fila = {
      id: doc.id,
      hora: paymentTime,
      fecha: paymentDate,
      medio:
        typeof datos['paymentMethod'] === 'string' ? datos['paymentMethod'] : '',
      montoSoles: amount,
      codigo:
        typeof datos['transactionCode'] === 'string'
          ? datos['transactionCode']
          : '',
      origen: typeof datos['source'] === 'string' ? datos['source'] : '',
      pagador:
        typeof datos['payerName'] === 'string' && datos['payerName'].trim() !== ''
          ? datos['payerName']
          : null,
      sucursal: datos['sucursal'],
      estadoVerificacion: estadoVerificacionDe(datos),
    }
    salida.push({
      fila,
      cruce:
        instante === null
          ? null
          : cobroDesdeSoles({
              id: doc.id,
              amount,
              paymentMethod: fila.medio,
              sucursal: datos['sucursal'],
              instanteMs: instante,
            }),
    })
  }
  return salida
}

function sucursalDeConsulta(
  actor: ActorDeCaja,
  pedida: SucursalDeCruce | undefined,
): SucursalDeCruce | undefined {
  return sucursalDeConsultaDePagos(actor, pedida)
}

async function guardarPropuestas(
  propuestas: readonly PropuestaDeCruce[],
  cobros: ReadonlyMap<string, SucursalDeCruce>,
  fecha: string,
): Promise<void> {
  const lote = bd().batch()
  let escrituras = 0
  for (const propuesta of propuestas) {
    const sucursal = cobros.get(propuesta.cobroId)
    if (sucursal === undefined) continue
    const ref = vinculosCol().doc(propuesta.cobroId)
    const actual = await ref.get()
    const estado = actual.get('estado')
    if (estado === 'confirmado' || estado === 'rechazado') continue
    lote.set(
      ref,
      {
        paymentId: propuesta.cobroId,
        sucursal,
        paymentDate: fecha,
        estado: 'propuesto',
        certeza: propuesta.certeza,
        ambiguo: propuesta.ambiguo,
        ventaPropuestaId: propuesta.ventaId,
        ventaVinculadaId: null,
        candidatos: propuesta.candidatos.map((c) => c.ventaId),
        propuestoEn: FieldValue.serverTimestamp(),
        decididoPor: null,
        decididoEn: null,
      },
      { merge: true },
    )
    escrituras += 1
  }
  if (escrituras > 0) await lote.commit()
}

export async function listarPagosRecibidos(
  identidad: Identidad,
  entrada: { readonly fecha: string; readonly sucursal?: SucursalDeCruce },
): Promise<ListadoDePagosRecibidos> {
  const actor = await exigirActorDeCaja(identidad)
  const sucursal = sucursalDeConsulta(actor, entrada.sucursal)
  const [ventas, cobros] = await Promise.all([
    ventasDelDia(entrada.fecha, sucursal),
    cobrosDelDia(entrada.fecha, sucursal),
  ])

  const cruces = cobros
    .map((c) => c.cruce)
    .filter((c): c is CobroParaCruce => c !== null)
  const propuestas = proponerCruces(ventas, cruces)
  const sucursalPorCobro = new Map(
    cobros.map((c) => [c.fila.id, c.fila.sucursal] as const),
  )
  await guardarPropuestas(propuestas, sucursalPorCobro, entrada.fecha)

  let consultaVinculos = vinculosCol().where('paymentDate', '==', entrada.fecha)
  if (sucursal !== undefined) {
    consultaVinculos = consultaVinculos.where('sucursal', '==', sucursal)
  }
  const vinculosSnap = await consultaVinculos.get()
  const vinculos = new Map(vinculosSnap.docs.map((d) => [d.id, d.data()]))
  const ventasPorId = new Map(ventas.map((v) => [v.id, v]))

  const pagos: FilaDePagoRecibido[] = cobros.map(({ fila }) => {
    const vinculo = vinculos.get(fila.id)
    const estado =
      vinculo?.['estado'] === 'confirmado' ||
      vinculo?.['estado'] === 'rechazado' ||
      vinculo?.['estado'] === 'propuesto'
        ? vinculo['estado']
        : 'sin_propuesta'
    const ventaPropuestaId =
      typeof vinculo?.['ventaPropuestaId'] === 'string'
        ? vinculo['ventaPropuestaId']
        : null
    const ventaVinculadaId =
      typeof vinculo?.['ventaVinculadaId'] === 'string'
        ? vinculo['ventaVinculadaId']
        : null
    const ventaId = ventaVinculadaId ?? ventaPropuestaId
    return {
      ...fila,
      vinculo: {
        estado,
        certeza: typeof vinculo?.['certeza'] === 'string' ? vinculo['certeza'] : null,
        ambiguo: vinculo?.['ambiguo'] === true,
        ventaPropuestaId,
        ventaVinculadaId,
        ventaEtiqueta:
          ventaId === null ? null : (ventasPorId.get(ventaId)?.etiqueta ?? ventaId),
      },
    }
  })

  pagos.sort((a, b) => b.hora.localeCompare(a.hora) || a.id.localeCompare(b.id))

  return {
    sucursal: sucursal ?? null,
    pagos,
    ventas: ventas
      .filter((v) => v.sucursal !== null && !v.anulada && v.condicion === 'contado')
      .map((v) => ({
        id: v.id,
        etiqueta: v.etiqueta,
        totalCentimos: v.totalCentimos,
        medio: v.medio,
        hora: limaTimeHm(v.emitidoEnMs),
        sucursal: v.sucursal as SucursalDeCruce,
      })),
  }
}

async function leerCobroDeActor(
  actor: ActorDeCaja,
  paymentId: string,
): Promise<{ sucursal: SucursalDeCruce; fecha: string }> {
  const snap = await bd().collection(COLECCIONES.cobrosDelDia).doc(paymentId).get()
  if (!snap.exists) fallar('no_encontrado', { recurso: 'cobro' })
  const sucursal = snap.get('sucursal')
  if (!esSucursalDeCaja(sucursal)) fallar('peticion_invalida', { campo: 'sucursal' })
  if (!actor.esAdmin && sucursal !== actor.sucursal) {
    fallar('rol_insuficiente', { sucursal })
  }
  const fecha =
    typeof snap.get('paymentDate') === 'string' ? snap.get('paymentDate') : ''
  return { sucursal, fecha }
}

export async function confirmarVinculoDeCobro(
  identidad: Identidad,
  paymentId: string,
): Promise<void> {
  const actor = await exigirActorDeCaja(identidad)
  await leerCobroDeActor(actor, paymentId)
  const ref = vinculosCol().doc(paymentId)
  const snap = await ref.get()
  if (!snap.exists) fallar('no_encontrado', { recurso: 'vinculo' })
  if (snap.get('estado') !== 'propuesto') {
    fallar('peticion_invalida', { campo: 'estado' })
  }
  const propuesta: PropuestaDeCruce = {
    cobroId: paymentId,
    ventaId:
      typeof snap.get('ventaPropuestaId') === 'string'
        ? snap.get('ventaPropuestaId')
        : null,
    certeza: null,
    ambiguo: snap.get('ambiguo') === true,
    candidatos: [],
    estado: 'propuesto',
  }
  const decidido = confirmarPropuesta({
    propuesta,
    decididoPor: actor.uid,
  })
  await ref.update({
    estado: decidido.estado,
    ventaVinculadaId: decidido.ventaId,
    decididoPor: decidido.decididoPor,
    decididoEn: FieldValue.serverTimestamp(),
  })
}

export async function rechazarVinculoDeCobro(
  identidad: Identidad,
  paymentId: string,
): Promise<void> {
  const actor = await exigirActorDeCaja(identidad)
  await leerCobroDeActor(actor, paymentId)
  const decidido = rechazarPropuesta({
    cobroId: paymentId,
    decididoPor: actor.uid,
  })
  await vinculosCol().doc(paymentId).set(
    {
      paymentId,
      estado: decidido.estado,
      ventaVinculadaId: null,
      decididoPor: decidido.decididoPor,
      decididoEn: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )
}

export async function vincularCobroAMano(
  identidad: Identidad,
  entrada: { readonly paymentId: string; readonly ventaId: string },
): Promise<void> {
  const actor = await exigirActorDeCaja(identidad)
  const cobro = await leerCobroDeActor(actor, entrada.paymentId)
  const venta = await bd()
    .collection(COLECCIONES.comprobantes)
    .doc(entrada.ventaId)
    .get()
  if (!venta.exists) fallar('comprobante_no_encontrado')
  const local = venta.get('local')
  if (!esLocal(local) || local !== cobro.sucursal) {
    fallar('peticion_invalida', { campo: 'sucursal' })
  }
  if (venta.get('estado') === 'anulado') {
    fallar('peticion_invalida', { campo: 'estado' })
  }
  const condicionPago = venta.get('condicionPago')
  if (
    condicionPago !== null &&
    typeof condicionPago === 'object' &&
    (condicionPago as { tipo?: unknown }).tipo === 'credito'
  ) {
    fallar('peticion_invalida', { campo: 'condicionPago' })
  }
  const medioPago = venta.get('medioPago')
  const medio =
    medioPago !== null &&
    typeof medioPago === 'object' &&
    typeof (medioPago as { medio?: unknown }).medio === 'string'
      ? (medioPago as { medio: string }).medio
      : ''
  if (!esMedioDigitalDeVenta(medio)) {
    fallar('peticion_invalida', { campo: 'medioPago' })
  }
  const decidido = reasignarVinculo({
    cobroId: entrada.paymentId,
    ventaId: entrada.ventaId,
    decididoPor: actor.uid,
  })
  await vinculosCol().doc(entrada.paymentId).set(
    {
      paymentId: entrada.paymentId,
      sucursal: cobro.sucursal,
      paymentDate: cobro.fecha,
      estado: decidido.estado,
      ventaVinculadaId: decidido.ventaId,
      ventaPropuestaId: decidido.ventaId,
      decididoPor: decidido.decididoPor,
      decididoEn: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )
}
