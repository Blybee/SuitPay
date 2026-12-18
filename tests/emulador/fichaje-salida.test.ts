import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { diaEnLima } from '../../src/domain/anulacion/ventana.ts'
import { claveDeNombre } from '../../src/domain/fichaje/reglas.ts'
import { esErrorDeSuitPay } from '../../src/server/errores.ts'
import {
  aprobarSolicitudes,
  editarMarca,
  rechazarSolicitud,
  solicitarEntrada,
} from '../../src/server/fichaje/gestionar.ts'
import { bd, COLECCIONES, DOCUMENTOS } from '../../src/server/firebase/admin.ts'

/**
 * La salida se aprueba contra el emulador: el día, el candado y el documento
 * del mes son efectos de la transacción, no se pueden afirmar con un mock.
 */

const EMULADOR = { host: '127.0.0.1', puerto: 8080 }

async function emuladorEscuchando(): Promise<boolean> {
  try {
    await fetch(`http://${EMULADOR.host}:${EMULADOR.puerto}/`)
    return true
  } catch {
    return false // pragma: allowlist secret
  }
}

const hayEmulador = await emuladorEscuchando()

if (!hayEmulador) {
  console.warn('\n  AVISO: fichaje-salida NO se verificó (sin emulador).\n')
}

const describeConEmulador = describe.skipIf(!hayEmulador)

function rutaDe(documento: string): [string, string] {
  const [coleccion, id] = documento.split('/')
  return [coleccion ?? 'config', id ?? 'contadorFichajes']
}

async function vaciar(coleccion: string): Promise<void> {
  const documentos = await bd().collection(coleccion).listDocuments()
  await Promise.all(documentos.map((cada) => cada.delete()))
}

async function marcasDelDia(nombre: string, dia: string) {
  const clave = claveDeNombre(nombre)
  return bd()
    .collection(COLECCIONES.fichajes)
    .where('nombreClave', '==', clave)
    .where('diaLima', '==', dia)
    .get()
}

describeConEmulador('aprobación de salida', () => {
  beforeAll(() => {
    process.env['FIRESTORE_EMULATOR_HOST'] =
      `${EMULADOR.host}:${EMULADOR.puerto}`
    process.env['GOOGLE_CLOUD_PROJECT'] = 'demo-suitpay'
    bd()
  })

  afterAll(async () => {
    if (!hayEmulador) return
    await vaciar(COLECCIONES.fichajes)
    await vaciar(COLECCIONES.fichajeReservas)
  })

  beforeEach(async () => {
    await vaciar(COLECCIONES.fichajes)
    await vaciar(COLECCIONES.fichajeReservas)
    for (const documento of [
      DOCUMENTOS.contadorFichajes,
      DOCUMENTOS.rosterFichaje,
      DOCUMENTOS.ultimoFichaje,
    ]) {
      const [coleccion, id] = rutaDe(documento)
      await bd().collection(coleccion).doc(id).delete()
    }
  })

  it('agrega la salida al registro de la entrada sin duplicar ni cambiar el estado', async () => {
    const nombre = 'Ana Quispe'
    const manana = new Date('2026-06-15T11:30:00-05:00')
    const noche = new Date('2026-06-15T20:05:00-05:00')
    const entrada = await solicitarEntrada(nombre, 'lampa', manana)
    expect(entrada.tipo).toBe('entrada')
    await aprobarSolicitudes([entrada.id], 'jefe-1', manana)

    const antes = await marcasDelDia(nombre, '2026-06-15')
    expect(antes.size).toBe(1)
    const previo = antes.docs[0]?.data()
    expect(previo?.['estadoDia']).toBe('tardanza')
    const folio = previo?.['folio']
    const horaEntrada = previo?.['horaEntrada']

    const salida = await solicitarEntrada(nombre, 'lampa', noche)
    expect(salida.tipo).toBe('salida')
    expect(salida.id).not.toBe(entrada.id)
    await aprobarSolicitudes([salida.id], 'jefe-1', noche)

    const despues = await marcasDelDia(nombre, '2026-06-15')
    expect(despues.size).toBe(1)
    const dia = despues.docs[0]
    expect(dia?.id).toBe(antes.docs[0]?.id)
    expect(dia?.get('estadoDia')).toBe('tardanza')
    expect(dia?.get('folio')).toBe(folio)
    expect(dia?.get('horaEntrada')?.toMillis()).toBe(
      horaEntrada instanceof Timestamp ? horaEntrada.toMillis() : -1,
    )
    expect(dia?.get('horaSalida')?.toMillis()).toBe(noche.getTime())
    expect(dia?.get('salidaAprobadaPor')).toBe('jefe-1')

    const solicitud = await bd()
      .collection(COLECCIONES.fichajes)
      .doc(salida.id)
      .get()
    expect(solicitud.get('estadoSolicitud')).toBe('aprobada')
    expect(solicitud.get('tipo')).toBe('salida')
    expect(solicitud.get('diaLima')).toBeUndefined()
    expect(solicitud.get('estadoDia')).toBeUndefined()

    const otra = await solicitarEntrada(
      nombre,
      'lampa',
      new Date('2026-06-15T21:00:00-05:00'),
    )
    await expect(
      aprobarSolicitudes(
        [otra.id],
        'jefe-1',
        new Date('2026-06-15T21:10:00-05:00'),
      ),
    ).rejects.toSatisfy(
      (error: unknown) =>
        esErrorDeSuitPay(error) && error.codigo === 'salida_ya_registrada',
    )
    const sigueUno = await marcasDelDia(nombre, '2026-06-15')
    expect(sigueUno.size).toBe(1)
  })

  it('guarda la salida cuando ese día no tiene entrada', async () => {
    const nombre = 'Mia Rios'
    const noche = new Date('2026-06-16T20:12:00-05:00')
    const salida = await solicitarEntrada(nombre, 'paruro', noche)
    expect(salida.tipo).toBe('salida')
    await aprobarSolicitudes([salida.id], 'jefe-1', noche)

    const marcas = await marcasDelDia(nombre, '2026-06-16')
    expect(marcas.size).toBe(1)
    const dia = marcas.docs[0]
    expect(dia?.get('horaSalida')?.toMillis()).toBe(noche.getTime())
    expect(dia?.get('horaEntrada')).toBeNull()
    expect(dia?.get('estadoDia')).toBeUndefined()
    expect(dia?.get('diaLima')).toBe('2026-06-16')

    const clave = claveDeNombre(nombre)
    const reserva = await bd()
      .collection(COLECCIONES.fichajeReservas)
      .doc(`${clave}__2026-06-16`)
      .get()
    expect(reserva.get('fichajeId')).toBe(dia?.id)

    const repetida = await solicitarEntrada(
      nombre,
      'paruro',
      new Date('2026-06-16T20:40:00-05:00'),
    )
    await expect(
      aprobarSolicitudes(
        [repetida.id],
        'jefe-1',
        new Date('2026-06-16T20:41:00-05:00'),
      ),
    ).rejects.toSatisfy(
      (error: unknown) =>
        esErrorDeSuitPay(error) && error.codigo === 'salida_ya_registrada',
    )
  })

  it('asigna la salida al día Lima del envío aunque se apruebe después de medianoche', async () => {
    const nombre = 'Nora Vega'
    const envio = new Date('2026-06-15T23:40:00-05:00')
    const aprobacion = new Date('2026-06-16T00:20:00-05:00')
    expect(diaEnLima(envio)).toBe('2026-06-15')
    expect(diaEnLima(aprobacion)).toBe('2026-06-16')

    const salida = await solicitarEntrada(nombre, 'lampa', envio)
    expect(salida.tipo).toBe('salida')
    await aprobarSolicitudes([salida.id], 'jefe-1', aprobacion)

    const delEnvio = await marcasDelDia(nombre, '2026-06-15')
    const delDiaSiguiente = await marcasDelDia(nombre, '2026-06-16')
    expect(delEnvio.size).toBe(1)
    expect(delDiaSiguiente.size).toBe(0)
    expect(delEnvio.docs[0]?.get('horaSalida')?.toMillis()).toBe(
      aprobacion.getTime(),
    )
  })

  it('una entrada pendiente no bloquea la salida, y rechazar la salida no suelta la entrada', async () => {
    const nombre = 'Pedro Sol'
    const manana = new Date('2026-06-17T09:10:00-05:00')
    const noche = new Date('2026-06-17T20:00:00-05:00')
    const entrada = await solicitarEntrada(nombre, 'paruro', manana)
    expect(entrada.repetida).toBe(false) // pragma: allowlist secret
    expect(entrada.tipo).toBe('entrada')

    const salida = await solicitarEntrada(nombre, 'paruro', noche)
    expect(salida.tipo).toBe('salida')
    expect(salida.repetida).toBe(false) // pragma: allowlist secret
    expect(salida.id).not.toBe(entrada.id)

    const entradaSigue = await solicitarEntrada(
      nombre,
      'paruro',
      new Date('2026-06-17T09:20:00-05:00'),
    )
    expect(entradaSigue.repetida).toBe(true)
    expect(entradaSigue.id).toBe(entrada.id)

    await rechazarSolicitud(salida.id, 'jefe-1')
    const salidaNueva = await solicitarEntrada(
      nombre,
      'paruro',
      new Date('2026-06-17T20:15:00-05:00'),
    )
    expect(salidaNueva.repetida).toBe(false) // pragma: allowlist secret
    expect(salidaNueva.id).not.toBe(salida.id)

    const entradaTrasRechazo = await solicitarEntrada(
      nombre,
      'paruro',
      new Date('2026-06-17T09:30:00-05:00'),
    )
    expect(entradaTrasRechazo.repetida).toBe(true)
    expect(entradaTrasRechazo.id).toBe(entrada.id)
  })

  it('editar la marca agrega la salida y la borra si queda vacía', async () => {
    const nombre = 'Leo Ramos'
    const manana = new Date('2026-06-18T10:00:00-05:00')
    const entrada = await solicitarEntrada(nombre, 'lampa', manana)
    await aprobarSolicitudes([entrada.id], 'jefe-1', manana)
    const marcas = await marcasDelDia(nombre, '2026-06-18')
    const id = marcas.docs[0]?.id
    expect(id).toBeDefined()
    if (id === undefined) return

    await editarMarca(
      id,
      {
        hora: '10:00',
        horaSalida: '21:15',
        estado: 'presente',
        observacion: '',
        sucursal: 'lampa',
      },
      'jefe-1',
    )
    const conSalida = await bd().collection(COLECCIONES.fichajes).doc(id).get()
    expect(conSalida.get('estadoDia')).toBe('presente')
    expect(conSalida.get('horaSalida')?.toMillis()).toBe(
      new Date('2026-06-18T21:15:00-05:00').getTime(),
    )

    await editarMarca(
      id,
      {
        hora: '10:04',
        horaSalida: null,
        estado: 'presente',
        observacion: '',
        sucursal: 'lampa',
      },
      'jefe-1',
    )
    const sinSalida = await bd().collection(COLECCIONES.fichajes).doc(id).get()
    expect(sinSalida.get('horaSalida')).toBeUndefined()
    expect(sinSalida.get('horaEntrada')?.toMillis()).toBe(
      new Date('2026-06-18T10:04:00-05:00').getTime(),
    )
    expect(sinSalida.get('estadoDia')).toBe('presente')
  })
})
