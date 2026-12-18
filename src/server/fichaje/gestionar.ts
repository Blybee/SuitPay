import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import type {
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
} from 'firebase-admin/firestore'
import { diaEnLima } from '../../domain/anulacion/ventana.ts'
import { planificarLoteManual } from '../../domain/fichaje/lote-manual.ts'
import { esLocal } from '../../domain/locales/mapa.ts'
import type { Local } from '../../domain/locales/mapa.ts'
import {
  claveDeNombre,
  estadoAlAprobar,
  horaDeEntradaDe,
  horariosDesde,
  indiceDeSemanaEnLima,
  instanteDesdeFechaHoraLima,
  minutosDelDiaEnLima,
  nombreParaMostrar,
  semanaCompleta,
  sucursalDeFichaje,
  tipoDeSolicitudGuardado,
  tipoDeSolicitudPorHora,
} from '../../domain/fichaje/reglas.ts'
import type {
  EstadoDeMarca,
  TipoDeSolicitud,
} from '../../domain/fichaje/reglas.ts'
import { fallar } from '../errores.ts'
import { bd, COLECCIONES, DOCUMENTOS } from '../firebase/admin.ts'

/**
 * Fichaje de entrada. El cliente del jefe solo lee; toda escritura pasa por
 * aquí, con el Admin SDK, para que una solicitud pública no abra las reglas.
 */

const ESTADOS: readonly EstadoDeMarca[] = [
  'presente',
  'tardanza',
  'falta',
  'justificado',
]

export interface AltaManual {
  readonly nombre: string
  readonly fecha: string
  readonly hora: string
  readonly estado: EstadoDeMarca
  readonly observacion: string
  readonly sucursal?: Local
}

export interface AltaManualVariosDias {
  readonly nombre: string
  readonly fechas: readonly string[]
  readonly hora: string
  readonly estado: EstadoDeMarca
  readonly observacion: string
  readonly sucursal?: Local
}

export interface ResultadoDeLoteManual {
  readonly folio: number
  readonly cantidad: number
  readonly mensaje: string
}

export interface ResultadoDeSolicitud {
  readonly id: string
  readonly repetida: boolean
  readonly tipo: TipoDeSolicitud
}

interface NombreDeRoster {
  readonly clave: string
  readonly nombre: string
}

function referenciaDeRuta(ruta: string) {
  const [coleccion, documento] = ruta.split('/')
  return bd()
    .collection(coleccion ?? 'config')
    .doc(documento ?? 'contadorFichajes')
}

function esEstado(valor: unknown): valor is EstadoDeMarca {
  return (
    typeof valor === 'string' && (ESTADOS as readonly string[]).includes(valor)
  )
}

function horaCorta(instante: Date): string {
  const minutos = minutosDelDiaEnLima(instante)
  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  return `${String(horas).padStart(2, '0')}:${String(resto).padStart(2, '0')}`
}

function leerRoster(datos: DocumentData | undefined): NombreDeRoster[] {
  const lista = datos?.['nombres']
  if (!Array.isArray(lista)) return []
  return lista.flatMap((cada) => {
    if (typeof cada !== 'object' || cada === null) return []
    const fila = cada as Record<string, unknown>
    if (
      typeof fila['clave'] !== 'string' ||
      typeof fila['nombre'] !== 'string'
    ) {
      return []
    }
    return [{ clave: fila['clave'], nombre: fila['nombre'] }]
  })
}

function ultimoNumero(datos: DocumentData | undefined): number {
  return typeof datos?.['ultimoNumero'] === 'number' ? datos['ultimoNumero'] : 0
}

/** La omisión es Lampa. Un valor que no es local se rechaza. */
function sucursalEscrita(valor: unknown): Local {
  if (valor === undefined) return 'lampa'
  if (!esLocal(valor)) fallar('peticion_invalida', { campo: 'sucursal' })
  return valor
}

function reservaDeDia(clave: string, dia: string) {
  return bd().collection(COLECCIONES.fichajeReservas).doc(`${clave}__${dia}`)
}

function candadoPendiente(clave: string) {
  return bd().collection(COLECCIONES.fichajeReservas).doc(`pendiente__${clave}`)
}

function candadoPendienteSalida(clave: string) {
  return bd()
    .collection(COLECCIONES.fichajeReservas)
    .doc(`pendiente_salida__${clave}`)
}

function candadoDe(clave: string, tipo: TipoDeSolicitud) {
  return tipo === 'salida'
    ? candadoPendienteSalida(clave)
    : candadoPendiente(clave)
}

function instanteGuardado(valor: unknown): Date | null {
  if (valor instanceof Timestamp) return valor.toDate()
  return null
}

function tieneHoraSalida(valor: unknown): boolean {
  return valor !== null && valor !== undefined
}

/**
 * El tipo lo decide el reloj del servidor (`ahora`), nunca el cliente.
 * El tercer argumento existe para las pruebas: en producción es `new Date()`.
 */
export async function solicitarEntrada(
  crudo: string,
  sucursalEntrada?: Local,
  ahora: Date = new Date(),
): Promise<ResultadoDeSolicitud> {
  const nombre = nombreParaMostrar(crudo)
  if (nombre === null) fallar('peticion_invalida', { campo: 'nombre' })
  const sucursal = sucursalEscrita(sucursalEntrada)
  const clave = claveDeNombre(nombre)
  const tipo = tipoDeSolicitudPorHora(ahora)

  const id = await bd().runTransaction(async (tx) => {
    const candado = candadoDe(clave, tipo)
    const existente = await tx.get(candado)
    if (existente.exists) {
      const previo = existente.get('fichajeId')
      if (typeof previo === 'string') {
        const ficha = await tx.get(
          bd().collection(COLECCIONES.fichajes).doc(previo),
        )
        return {
          id: previo,
          repetida: true,
          tipo: ficha.exists
            ? tipoDeSolicitudGuardado(ficha.get('tipo'))
            : tipo,
        }
      }
    }

    const ref = bd().collection(COLECCIONES.fichajes).doc()
    tx.set(ref, {
      nombre,
      nombreClave: clave,
      sucursal,
      tipo,
      origen: 'solicitud',
      estadoSolicitud: 'pendiente',
      solicitadaEn: Timestamp.fromDate(ahora),
      horaEntrada: null,
      diaLima: null,
      estadoDia: null,
      resueltaPor: null,
      resueltaEn: null,
      observacion: null,
      folio: null,
    })
    tx.set(candado, { fichajeId: ref.id })
    return { id: ref.id, repetida: false, tipo } // pragma: allowlist secret
  })

  return id
}

/**
 * Aprueba solicitudes pendientes. La hora escrita es el instante de esta
 * llamada —el reloj del servidor—, igual para la entrada y para la salida.
 *
 * La entrada usa el día Lima de la aprobación. Si ese día ya tiene registro,
 * se salta; si era la única, falla con `entrada_ya_registrada`.
 *
 * La salida usa el día Lima de `solicitadaEn`, para que una aprobación
 * pasada la medianoche quede en el día del envío. Si ese día ya tiene
 * `horaSalida`, falla con `salida_ya_registrada`. Si hay entrada, la salida
 * se agrega a ese documento sin tocar estado, folio ni tardanzas. Si no hay
 * entrada, se guarda un registro del día solo con salida. La solicitud queda
 * aprobada sin `diaLima` ni `estadoDia`, así el mes no duplica la fila.
 *
 * `ahora` es el reloj del servidor. El argumento existe para las pruebas.
 */
export async function aprobarSolicitudes(
  ids: readonly string[],
  uid: string,
  ahora: Date = new Date(),
): Promise<number> {
  const unicos = [
    ...new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0)),
  ]
  if (unicos.length === 0) fallar('peticion_invalida', { campo: 'ids' })

  const marca = Timestamp.fromDate(ahora)
  const diaDeEntrada = diaEnLima(ahora)

  return bd().runTransaction(async (tx) => {
    const contadorRef = referenciaDeRuta(DOCUMENTOS.contadorFichajes)
    const rosterRef = referenciaDeRuta(DOCUMENTOS.rosterFichaje)
    const ultimoRef = referenciaDeRuta(DOCUMENTOS.ultimoFichaje)
    const contador = await tx.get(contadorRef)
    const rosterSnap = await tx.get(rosterRef)

    const fichas: DocumentSnapshot[] = []
    for (const id of unicos) {
      fichas.push(await tx.get(bd().collection(COLECCIONES.fichajes).doc(id)))
    }

    const pendientes = fichas.filter(
      (ficha) => ficha.exists && ficha.get('estadoSolicitud') === 'pendiente',
    )

    const casos: {
      ficha: DocumentSnapshot
      tipo: TipoDeSolicitud
      clave: string
      nombre: string
      dia: string
      reservaRef: DocumentReference
      reserva: DocumentSnapshot
      candadoRef: DocumentReference
      candado: DocumentSnapshot
      diaDoc: DocumentSnapshot | null
    }[] = []
    for (const ficha of pendientes) {
      const tipo = tipoDeSolicitudGuardado(ficha.get('tipo'))
      const clave = String(ficha.get('nombreClave'))
      const dia =
        tipo === 'salida'
          ? diaEnLima(instanteGuardado(ficha.get('solicitadaEn')) ?? ahora)
          : diaDeEntrada
      const reservaRef = reservaDeDia(clave, dia)
      const candadoRef = candadoDe(clave, tipo)
      const reserva = await tx.get(reservaRef)
      let diaDoc: DocumentSnapshot | null = null
      if (tipo === 'salida' && reserva.exists) {
        const idDia = reserva.get('fichajeId')
        if (typeof idDia === 'string') {
          diaDoc = await tx.get(
            bd().collection(COLECCIONES.fichajes).doc(idDia),
          )
        }
      }
      casos.push({
        ficha,
        tipo,
        clave,
        nombre: String(ficha.get('nombre')),
        dia,
        reservaRef,
        reserva,
        candadoRef,
        candado: await tx.get(candadoRef),
        diaDoc,
      })
    }

    const ocupada = (caso: (typeof casos)[number]): boolean =>
      caso.tipo === 'entrada'
        ? caso.reserva.exists
        : caso.diaDoc?.exists === true &&
          tieneHoraSalida(caso.diaDoc.get('horaSalida'))

    if (unicos.length === 1 && pendientes.length === 0) {
      const ficha = fichas[0]
      if (ficha?.exists && ficha.get('estadoSolicitud') === 'aprobada') return 0
      if (!ficha?.exists) fallar('no_encontrado')
      fallar('solicitud_ya_resuelta')
    }

    const unico = casos[0]
    if (
      unicos.length === 1 &&
      casos.length === 1 &&
      unico !== undefined &&
      ocupada(unico)
    ) {
      fallar(
        unico.tipo === 'salida'
          ? 'salida_ya_registrada'
          : 'entrada_ya_registrada',
      )
    }

    const libres = casos.filter((caso) => !ocupada(caso))
    if (libres.length === 0) return 0

    let folio = ultimoNumero(contador.data())
    const roster = leerRoster(rosterSnap.data())
    const horarios = horariosDesde(rosterSnap.get('horarios'))
    let ultimoPayload: Record<string, unknown> | null = null

    for (const caso of libres) {
      const sucursal = sucursalDeFichaje(caso.ficha.get('sucursal'))
      if (!roster.some((fila) => fila.clave === caso.clave)) {
        roster.push({ clave: caso.clave, nombre: caso.nombre })
      }

      if (caso.tipo === 'entrada') {
        folio += 1
        const decision = estadoAlAprobar({
          instante: ahora,
          sucursalDocumento: caso.ficha.get('sucursal'),
          horaEntradaMinutos: horaDeEntradaDe(
            horarios,
            caso.clave,
            indiceDeSemanaEnLima(ahora),
            sucursal,
          ),
        })
        tx.update(caso.ficha.ref, {
          estadoSolicitud: 'aprobada',
          tipo: 'entrada',
          sucursal: decision.sucursal,
          horaEntrada: marca,
          diaLima: caso.dia,
          estadoDia: decision.estado,
          resueltaPor: uid,
          resueltaEn: marca,
          folio,
        })
        tx.set(caso.reservaRef, { fichajeId: caso.ficha.id, diaLima: caso.dia })
        ultimoPayload = {
          nombre: caso.nombre,
          folio,
          diaLima: caso.dia,
          sucursal: decision.sucursal,
          horaEntrada: marca,
          estadoDia: decision.estado,
          origen: 'solicitud',
          tipo: 'entrada',
          hora: horaCorta(ahora),
        }
      } else {
        const solicitada = caso.ficha.get('solicitadaEn')
        const salidaSolicitadaEn =
          solicitada instanceof Timestamp ? solicitada : marca
        let diaId: string
        let folioDia: number
        let horaEntrada: Timestamp | null = null
        let estadoDia: EstadoDeMarca | null = null

        if (caso.diaDoc?.exists === true) {
          diaId = caso.diaDoc.id
          const folioExistente = caso.diaDoc.get('folio')
          folioDia = typeof folioExistente === 'number' ? folioExistente : folio
          const entrada = caso.diaDoc.get('horaEntrada')
          horaEntrada = entrada instanceof Timestamp ? entrada : null
          const estado = caso.diaDoc.get('estadoDia')
          estadoDia = esEstado(estado) ? estado : null
          tx.update(caso.diaDoc.ref, {
            horaSalida: marca,
            salidaAprobadaPor: uid,
            salidaSolicitadaEn,
          })
        } else {
          folio += 1
          folioDia = folio
          const ref = bd().collection(COLECCIONES.fichajes).doc()
          diaId = ref.id
          tx.set(ref, {
            nombre: caso.nombre,
            nombreClave: caso.clave,
            sucursal,
            origen: 'solicitud',
            estadoSolicitud: 'aprobada',
            tipo: 'salida',
            solicitadaEn: salidaSolicitadaEn,
            horaEntrada: null,
            horaSalida: marca,
            salidaAprobadaPor: uid,
            salidaSolicitadaEn,
            diaLima: caso.dia,
            resueltaPor: uid,
            resueltaEn: marca,
            observacion: null,
            folio: folioDia,
          })
        }

        tx.set(caso.reservaRef, { fichajeId: diaId, diaLima: caso.dia })
        tx.update(caso.ficha.ref, {
          estadoSolicitud: 'aprobada',
          tipo: 'salida',
          sucursal,
          resueltaPor: uid,
          resueltaEn: marca,
          diaLima: FieldValue.delete(),
          estadoDia: FieldValue.delete(),
        })
        ultimoPayload = {
          nombre: caso.nombre,
          folio: folioDia,
          diaLima: caso.dia,
          sucursal,
          horaEntrada,
          horaSalida: marca,
          estadoDia,
          origen: 'solicitud',
          tipo: 'salida',
          hora: horaCorta(ahora),
        }
      }

      if (
        caso.candado.exists &&
        caso.candado.get('fichajeId') === caso.ficha.id
      ) {
        tx.delete(caso.candado.ref)
      }
    }

    tx.set(contadorRef, {
      ultimoNumero: folio,
      actualizadoEn: FieldValue.serverTimestamp(),
    })
    tx.set(rosterRef, { nombres: roster }, { merge: true })
    if (ultimoPayload !== null) tx.set(ultimoRef, ultimoPayload)

    return libres.length
  })
}

export async function rechazarSolicitud(
  id: string,
  uid: string,
): Promise<void> {
  if (id.trim().length === 0) fallar('peticion_invalida', { campo: 'id' })

  await bd().runTransaction(async (tx) => {
    const ref = bd().collection(COLECCIONES.fichajes).doc(id)
    const ficha = await tx.get(ref)
    if (!ficha.exists) fallar('no_encontrado')
    const estado = ficha.get('estadoSolicitud')
    if (estado === 'rechazada') return
    if (estado !== 'pendiente') fallar('solicitud_ya_resuelta')

    const clave = String(ficha.get('nombreClave'))
    const candadoRef = candadoDe(
      clave,
      tipoDeSolicitudGuardado(ficha.get('tipo')),
    )
    const candado = await tx.get(candadoRef)

    tx.update(ref, {
      estadoSolicitud: 'rechazada',
      resueltaPor: uid,
      resueltaEn: FieldValue.serverTimestamp(),
    })
    if (candado.exists && candado.get('fichajeId') === id) {
      tx.delete(candadoRef)
    }
  })
}

export async function registrarManual(
  alta: AltaManual,
  uid: string,
): Promise<number> {
  const nombre = nombreParaMostrar(alta.nombre)
  if (nombre === null) fallar('peticion_invalida', { campo: 'nombre' })
  if (!esEstado(alta.estado)) fallar('peticion_invalida', { campo: 'estado' })
  const instante = instanteDesdeFechaHoraLima(alta.fecha, alta.hora)
  if (instante === null) fallar('peticion_invalida', { campo: 'fecha' })

  const observacion = alta.observacion.trim().slice(0, 400)
  const sucursal = sucursalEscrita(alta.sucursal)
  const clave = claveDeNombre(nombre)
  const dia = diaEnLima(instante)
  const marca = Timestamp.fromDate(instante)

  return bd().runTransaction(async (tx) => {
    const reservaRef = reservaDeDia(clave, dia)
    const reserva = await tx.get(reservaRef)
    if (reserva.exists) fallar('entrada_ya_registrada')

    const contadorRef = referenciaDeRuta(DOCUMENTOS.contadorFichajes)
    const rosterRef = referenciaDeRuta(DOCUMENTOS.rosterFichaje)
    const ultimoRef = referenciaDeRuta(DOCUMENTOS.ultimoFichaje)
    const contador = await tx.get(contadorRef)
    const rosterSnap = await tx.get(rosterRef)
    const folio = ultimoNumero(contador.data()) + 1
    const ref = bd().collection(COLECCIONES.fichajes).doc()
    const roster = leerRoster(rosterSnap.data())
    if (!roster.some((fila) => fila.clave === clave)) {
      roster.push({ clave, nombre })
    }

    tx.set(ref, {
      nombre,
      nombreClave: clave,
      sucursal,
      origen: 'manual',
      estadoSolicitud: 'aprobada',
      solicitadaEn: marca,
      horaEntrada: marca,
      diaLima: dia,
      estadoDia: alta.estado,
      resueltaPor: uid,
      resueltaEn: FieldValue.serverTimestamp(),
      observacion: observacion.length > 0 ? observacion : null,
      folio,
    })
    tx.set(reservaRef, { fichajeId: ref.id, diaLima: dia })
    tx.set(contadorRef, {
      ultimoNumero: folio,
      actualizadoEn: FieldValue.serverTimestamp(),
    })
    tx.set(rosterRef, { nombres: roster }, { merge: true })
    tx.set(ultimoRef, {
      nombre,
      folio,
      diaLima: dia,
      sucursal,
      horaEntrada: marca,
      estadoDia: alta.estado,
      origen: 'manual',
      hora: alta.hora,
    })
    return folio
  })
}

export async function registrarManualVariosDias(
  alta: AltaManualVariosDias,
  uid: string,
): Promise<ResultadoDeLoteManual> {
  const nombre = nombreParaMostrar(alta.nombre)
  if (nombre === null) fallar('peticion_invalida', { campo: 'nombre' })
  if (!esEstado(alta.estado)) fallar('peticion_invalida', { campo: 'estado' })

  const ahora = new Date()
  const previo = planificarLoteManual({
    ahora,
    fechas: alta.fechas,
    ocupadas: new Set(),
  })
  if (previo.tipo === 'rechazar') {
    fallar(previo.codigo, { mensaje: previo.mensaje })
  }
  for (const fecha of previo.fechas) {
    if (instanteDesdeFechaHoraLima(fecha, alta.hora) === null) {
      fallar('peticion_invalida', { campo: 'hora' })
    }
  }

  const observacion = alta.observacion.trim().slice(0, 400)
  const sucursal = sucursalEscrita(alta.sucursal)
  const clave = claveDeNombre(nombre)

  return bd().runTransaction(async (tx) => {
    const ocupadas = new Set<string>()
    for (const fecha of previo.fechas) {
      const reserva = await tx.get(reservaDeDia(clave, fecha))
      if (reserva.exists) ocupadas.add(fecha)
    }

    const contadorRef = referenciaDeRuta(DOCUMENTOS.contadorFichajes)
    const rosterRef = referenciaDeRuta(DOCUMENTOS.rosterFichaje)
    const ultimoRef = referenciaDeRuta(DOCUMENTOS.ultimoFichaje)
    const contador = await tx.get(contadorRef)
    const rosterSnap = await tx.get(rosterRef)

    const plan = planificarLoteManual({
      ahora,
      fechas: alta.fechas,
      ocupadas,
    })
    if (plan.tipo === 'rechazar') {
      fallar(plan.codigo, { mensaje: plan.mensaje })
    }

    const roster = leerRoster(rosterSnap.data())
    if (!roster.some((fila) => fila.clave === clave)) {
      roster.push({ clave, nombre })
    }

    let folio = ultimoNumero(contador.data())
    let ultima: { folio: number; dia: string; marca: Timestamp } | null = null
    for (const fecha of plan.fechas) {
      const instante = instanteDesdeFechaHoraLima(fecha, alta.hora)
      if (instante === null) fallar('peticion_invalida', { campo: 'hora' })
      folio += 1
      const marca = Timestamp.fromDate(instante)
      const ref = bd().collection(COLECCIONES.fichajes).doc()
      tx.set(ref, {
        nombre,
        nombreClave: clave,
        sucursal,
        origen: 'manual',
        estadoSolicitud: 'aprobada',
        solicitadaEn: marca,
        horaEntrada: marca,
        diaLima: fecha,
        estadoDia: alta.estado,
        resueltaPor: uid,
        resueltaEn: FieldValue.serverTimestamp(),
        observacion: observacion.length > 0 ? observacion : null,
        folio,
      })
      tx.set(reservaDeDia(clave, fecha), { fichajeId: ref.id, diaLima: fecha })
      ultima = { folio, dia: fecha, marca }
    }

    if (ultima === null) {
      fallar('entrada_ya_registrada', { mensaje: plan.mensaje })
    }

    tx.set(contadorRef, {
      ultimoNumero: ultima.folio,
      actualizadoEn: FieldValue.serverTimestamp(),
    })
    tx.set(rosterRef, { nombres: roster }, { merge: true })
    tx.set(ultimoRef, {
      nombre,
      folio: ultima.folio,
      diaLima: ultima.dia,
      sucursal,
      horaEntrada: ultima.marca,
      estadoDia: alta.estado,
      origen: 'manual',
      hora: alta.hora,
    })
    return {
      folio: ultima.folio,
      cantidad: plan.fechas.length,
      mensaje: plan.mensaje,
    }
  })
}

export async function editarMarca(
  id: string,
  cambio: {
    hora: string
    /** `null` borra la salida. Omitirla deja la que ya está. */
    horaSalida?: string | null
    estado: EstadoDeMarca
    observacion: string
    sucursal?: Local
  },
  uid: string,
): Promise<void> {
  if (id.trim().length === 0) fallar('peticion_invalida', { campo: 'id' })
  if (!esEstado(cambio.estado)) fallar('peticion_invalida', { campo: 'estado' })

  await bd().runTransaction(async (tx) => {
    const ref = bd().collection(COLECCIONES.fichajes).doc(id)
    const ficha = await tx.get(ref)
    if (!ficha.exists) fallar('no_encontrado')
    if (ficha.get('estadoSolicitud') !== 'aprobada') {
      fallar('solicitud_ya_resuelta')
    }
    const dia = ficha.get('diaLima')
    if (typeof dia !== 'string') fallar('peticion_invalida', { campo: 'fecha' })
    const instante = instanteDesdeFechaHoraLima(dia, cambio.hora)
    if (instante === null) fallar('peticion_invalida', { campo: 'hora' })

    const ultimoRef = referenciaDeRuta(DOCUMENTOS.ultimoFichaje)
    const ultimo = await tx.get(ultimoRef)
    const observacion = cambio.observacion.trim().slice(0, 400)
    const marca = Timestamp.fromDate(instante)
    const sucursal = sucursalDeFichaje(cambio.sucursal ?? ficha.get('sucursal'))
    const parche: Record<string, unknown> = {
      sucursal,
      horaEntrada: marca,
      estadoDia: cambio.estado,
      observacion: observacion.length > 0 ? observacion : null,
      resueltaPor: uid,
      resueltaEn: FieldValue.serverTimestamp(),
    }
    let horaSalidaUltimo: string | null | undefined
    if (cambio.horaSalida === null || cambio.horaSalida === '') {
      parche['horaSalida'] = FieldValue.delete()
      parche['salidaAprobadaPor'] = FieldValue.delete()
      parche['salidaSolicitadaEn'] = FieldValue.delete()
      horaSalidaUltimo = null
    } else if (cambio.horaSalida !== undefined) {
      const instanteSalida = instanteDesdeFechaHoraLima(dia, cambio.horaSalida)
      if (instanteSalida === null) {
        fallar('peticion_invalida', { campo: 'horaSalida' })
      }
      parche['horaSalida'] = Timestamp.fromDate(instanteSalida)
      parche['salidaAprobadaPor'] = uid
      horaSalidaUltimo = cambio.horaSalida
    }

    tx.update(ref, parche)

    if (
      ultimo.exists &&
      ultimo.get('folio') === ficha.get('folio') &&
      ultimo.get('diaLima') === dia
    ) {
      const parcheUltimo: Record<string, unknown> = {
        sucursal,
        horaEntrada: marca,
        hora: cambio.hora,
        estadoDia: cambio.estado,
      }
      if (horaSalidaUltimo === null) {
        parcheUltimo['horaSalida'] = FieldValue.delete()
      } else if (horaSalidaUltimo !== undefined) {
        parcheUltimo['horaSalida'] = Timestamp.fromDate(
          instanteDesdeFechaHoraLima(dia, horaSalidaUltimo) ?? instante,
        )
      }
      tx.set(ultimoRef, parcheUltimo, { merge: true })
    }
  })
}

/** Quita la entrada del día. La persona sigue en el equipo, como sin fichar. */
export async function eliminarMarca(id: string): Promise<void> {
  if (id.trim().length === 0) fallar('peticion_invalida', { campo: 'id' })

  await bd().runTransaction(async (tx) => {
    const ref = bd().collection(COLECCIONES.fichajes).doc(id)
    const ficha = await tx.get(ref)
    if (!ficha.exists) return
    if (ficha.get('estadoSolicitud') !== 'aprobada') {
      fallar('solicitud_ya_resuelta')
    }

    const clave = String(ficha.get('nombreClave'))
    const dia = String(ficha.get('diaLima') ?? '')
    const reservaRef = reservaDeDia(clave, dia)
    const reserva = await tx.get(reservaRef)
    const ultimoRef = referenciaDeRuta(DOCUMENTOS.ultimoFichaje)
    const ultimo = await tx.get(ultimoRef)

    tx.delete(ref)
    if (reserva.exists && reserva.get('fichajeId') === id) {
      tx.delete(reservaRef)
    }
    if (
      ultimo.exists &&
      ultimo.get('folio') === ficha.get('folio') &&
      ultimo.get('diaLima') === dia
    ) {
      tx.delete(ultimoRef)
    }
  })
}

/**
 * Borra todos los fichajes de una persona, sus reservas y su lugar en el
 * equipo. La ficha del mes desaparece porque ya no queda ningún registro.
 */
export async function eliminarHistorial(clave: string): Promise<void> {
  const limpia = clave.trim()
  if (limpia.length === 0) fallar('peticion_invalida', { campo: 'clave' })

  const instantanea = await bd()
    .collection(COLECCIONES.fichajes)
    .where('nombreClave', '==', limpia)
    .get()

  const lote = bd().batch()
  const dias = new Set<string>()
  for (const documento of instantanea.docs) {
    lote.delete(documento.ref)
    const dia = documento.get('diaLima')
    if (typeof dia === 'string' && dia.length > 0 && !dias.has(dia)) {
      dias.add(dia)
      lote.delete(reservaDeDia(limpia, dia))
    }
  }
  lote.delete(candadoPendiente(limpia))
  lote.delete(candadoPendienteSalida(limpia))

  const rosterRef = referenciaDeRuta(DOCUMENTOS.rosterFichaje)
  const rosterSnap = await rosterRef.get()
  const horarios = horariosDesde(rosterSnap.get('horarios'))
  delete horarios[limpia]
  lote.set(
    rosterRef,
    {
      nombres: leerRoster(rosterSnap.data()).filter(
        (fila) => fila.clave !== limpia,
      ),
      horarios,
    },
    { merge: true },
  )

  const ultimoRef = referenciaDeRuta(DOCUMENTOS.ultimoFichaje)
  const ultimo = await ultimoRef.get()
  if (
    ultimo.exists &&
    claveDeNombre(String(ultimo.get('nombre') ?? '')) === limpia
  ) {
    lote.delete(ultimoRef)
  }

  await lote.commit()
}

/** Saca a alguien del equipo de turno. No borra el histórico del mes. */
export async function quitarDelEquipo(clave: string): Promise<void> {
  const limpia = clave.trim()
  if (limpia.length === 0) fallar('peticion_invalida', { campo: 'clave' })

  const rosterRef = referenciaDeRuta(DOCUMENTOS.rosterFichaje)
  await bd().runTransaction(async (tx) => {
    const rosterSnap = await tx.get(rosterRef)
    const roster = leerRoster(rosterSnap.data()).filter(
      (fila) => fila.clave !== limpia,
    )
    tx.set(rosterRef, { nombres: roster }, { merge: true })
  })
}

/** Horas de entrada de lunes a sábado. Cada día laboral trae la suya. */
export async function fijarHorarioEntrada(
  clave: string,
  dias: Readonly<Record<string, string>>,
): Promise<void> {
  const limpia = clave.trim()
  const semana = semanaCompleta(dias)
  if (limpia.length === 0 || semana === null) {
    fallar('peticion_invalida', { campo: semana === null ? 'hora' : 'clave' })
  }

  const rosterRef = referenciaDeRuta(DOCUMENTOS.rosterFichaje)
  await bd().runTransaction(async (tx) => {
    const snap = await tx.get(rosterRef)
    const horarios = horariosDesde(snap.get('horarios'))
    horarios[limpia] = semana
    tx.set(rosterRef, { horarios }, { merge: true })
  })
}
