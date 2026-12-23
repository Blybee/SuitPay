import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import { bd, COLECCIONES } from '../../src/server/firebase/admin.ts'
import { recibirFotoWhatsApp } from '../../src/server/whatsapp/recibir.ts'
import {
  leerImagenFotoWhatsApp,
  listarFotosWhatsApp,
  marcarFotoWhatsApp,
  quitarFotoWhatsApp,
} from '../../src/server/whatsapp/tablero.ts'
import { procesarLoteWhatsApp } from '../../src/server/whatsapp/lote.ts'
import type { FotoEntranteWhatsApp } from '../../src/domain/whatsapp/payload.ts'
import type { Identidad } from '../../src/server/auth/verificar.ts'
import { limaTimeHm } from '../../src/domain/escaner/fecha-lima.ts'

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
const describeConEmulador = describe.skipIf(!hayEmulador)

const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEDAREA/8AAEwgD/9gAEAAoA/9k=',
  'base64',
)

function foto(
  parcial: Partial<FotoEntranteWhatsApp> & {
    mensajeId: string
    phoneNumberId: string
  },
): FotoEntranteWhatsApp {
  return {
    mediaId: 'media-demo',
    mimeType: 'image/jpeg',
    nombrePerfil: 'Cliente Demo',
    telefono: '51900000001',
    timestampUnix: 1_700_000_000,
    tipo: 'image',
    nombreArchivo: '',
    ...parcial,
  }
}

async function vaciar(coleccion: string): Promise<void> {
  const docs = await bd().collection(coleccion).listDocuments()
  await Promise.all(docs.map((d) => d.delete()))
}

const CAJERO_LAMPA: Identidad = {
  uid: 'cajero-lampa',
  rol: 'cajero',
  nombre: 'Cajero Lampa',
}
const CAJERO_PARURO: Identidad = {
  uid: 'cajero-paruro',
  rol: 'cajero',
  nombre: 'Cajero Paruro',
}
const JEFE: Identidad = {
  uid: 'jefe-demo',
  rol: 'jefe',
  nombre: 'Jefe Demo',
}
const ADMIN: Identidad = {
  uid: 'admin-demo',
  rol: 'administrador',
  nombre: 'Admin Demo',
}

describeConEmulador('fotos de WhatsApp en el emulador', () => {
  beforeAll(() => {
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
    process.env.FIREBASE_STORAGE_EMULATOR_HOST = '127.0.0.1:9199'
    process.env.GOOGLE_CLOUD_PROJECT = 'demo-suitpay'
    process.env.ASISTENCIA_SIMULADA = 'true'
  })

  beforeEach(async () => {
    await vaciar(COLECCIONES.whatsappFotos)
    await vaciar(COLECCIONES.whatsappNumeros)
    await vaciar(COLECCIONES.cobrosDelDia)
    await bd()
      .collection(COLECCIONES.whatsappNumeros)
      .doc('demo-phone-lampa')
      .set({
        sucursal: 'lampa',
      })
    await bd()
      .collection(COLECCIONES.whatsappNumeros)
      .doc('demo-phone-paruro')
      .set({
        sucursal: 'paruro',
      })
    await bd().collection(COLECCIONES.usuarios).doc('cajero-lampa').set({
      rol: 'cajero',
      sucursal: 'lampa',
      activo: true,
    })
    await bd().collection(COLECCIONES.usuarios).doc('cajero-paruro').set({
      rol: 'cajero',
      sucursal: 'paruro',
      activo: true,
    })
    await bd().collection(COLECCIONES.usuarios).doc('jefe-demo').set({
      rol: 'jefe',
      sucursal: 'lampa',
      activo: true,
    })
    await bd().collection(COLECCIONES.usuarios).doc('admin-demo').set({
      rol: 'administrador',
      sucursal: 'lampa',
      activo: true,
    })
  })

  it('el mismo id de mensaje no crea otra foto', async () => {
    const entrada = foto({
      mensajeId: 'wamid.repetido',
      phoneNumberId: 'demo-phone-lampa',
    })
    const primera = await recibirFotoWhatsApp(entrada, async () => ({
      bytes: JPEG,
      mimeType: 'image/jpeg',
    }))
    const segunda = await recibirFotoWhatsApp(entrada, async () => ({
      bytes: JPEG,
      mimeType: 'image/jpeg',
    }))
    expect(primera).toBe('creada')
    expect(segunda).toBe('duplicada')
    const snap = await bd().collection(COLECCIONES.whatsappFotos).get()
    expect(snap.size).toBe(1)
    expect(snap.docs[0]?.get('sucursal')).toBe('lampa')
  })

  it('un phone_number_id desconocido guarda la foto sin tienda', async () => {
    await recibirFotoWhatsApp(
      foto({
        mensajeId: 'wamid.sin-tienda',
        phoneNumberId: 'demo-phone-desconocido',
      }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    const docFoto = await bd()
      .collection(COLECCIONES.whatsappFotos)
      .doc('wamid.sin-tienda')
      .get()
    expect(docFoto.get('sucursal')).toBe(null)
    const deLampa = await listarFotosWhatsApp(CAJERO_LAMPA, {})
    expect(deLampa.map((f) => f.id)).not.toContain('wamid.sin-tienda')
  })

  it('el cajero de Lampa no ve fotos de Paruro', async () => {
    await recibirFotoWhatsApp(
      foto({ mensajeId: 'wamid.lampa', phoneNumberId: 'demo-phone-lampa' }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await recibirFotoWhatsApp(
      foto({
        mensajeId: 'wamid.paruro',
        phoneNumberId: 'demo-phone-paruro',
        telefono: '51900000002',
      }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    const lampa = await listarFotosWhatsApp(CAJERO_LAMPA, {})
    const paruro = await listarFotosWhatsApp(CAJERO_PARURO, {})
    expect(lampa.map((f) => f.id)).toEqual(['wamid.lampa'])
    expect(paruro.map((f) => f.id)).toEqual(['wamid.paruro'])
  })

  it('el jefe ve Lampa, Paruro y las fotos sin tienda', async () => {
    await recibirFotoWhatsApp(
      foto({ mensajeId: 'wamid.lampa', phoneNumberId: 'demo-phone-lampa' }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await recibirFotoWhatsApp(
      foto({
        mensajeId: 'wamid.paruro',
        phoneNumberId: 'demo-phone-paruro',
        telefono: '51900000002',
      }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await recibirFotoWhatsApp(
      foto({
        mensajeId: 'wamid.sin-tienda',
        phoneNumberId: 'demo-phone-desconocido',
        telefono: '51900000003',
      }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    const todas = await listarFotosWhatsApp(JEFE, {})
    expect(todas.map((f) => f.id).sort()).toEqual([
      'wamid.lampa',
      'wamid.paruro',
      'wamid.sin-tienda',
    ])
    const sinTienda = await listarFotosWhatsApp(JEFE, { sinTienda: true })
    expect(sinTienda.map((f) => f.id)).toEqual(['wamid.sin-tienda'])
  })

  it('el cajero de Lampa no procesa una foto de Paruro aunque la pida', async () => {
    await recibirFotoWhatsApp(
      foto({
        mensajeId: 'wamid.paruro',
        phoneNumberId: 'demo-phone-paruro',
        telefono: '51900000002',
      }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await marcarFotoWhatsApp(CAJERO_PARURO, 'wamid.paruro', 'es_pago')
    const resultado = await procesarLoteWhatsApp(
      CAJERO_LAMPA,
      ['wamid.paruro'],
      'ia',
    )
    expect(resultado[0]?.resultado).toBe('omitida')
    expect(resultado[0]?.motivo).toBe('sucursal')
    const cobros = await bd().collection(COLECCIONES.cobrosDelDia).get()
    expect(cobros.size).toBe(0)
  })

  it('una foto marcada no es pago no entra al lote ni crea cobro', async () => {
    await recibirFotoWhatsApp(
      foto({ mensajeId: 'wamid.cotiza', phoneNumberId: 'demo-phone-lampa' }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await marcarFotoWhatsApp(CAJERO_LAMPA, 'wamid.cotiza', 'no_es_pago')
    const resultado = await procesarLoteWhatsApp(
      CAJERO_LAMPA,
      ['wamid.cotiza'],
      'ia',
    )
    expect(resultado[0]?.resultado).toBe('omitida')
    expect(resultado[0]?.motivo).toBe('no_marcada_pago')
    const cobros = await bd().collection(COLECCIONES.cobrosDelDia).get()
    expect(cobros.size).toBe(0)
  })

  it('el lote no duplica un cobro si se procesa dos veces', async () => {
    await recibirFotoWhatsApp(
      foto({ mensajeId: 'wamid.pago', phoneNumberId: 'demo-phone-lampa' }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await marcarFotoWhatsApp(CAJERO_LAMPA, 'wamid.pago', 'es_pago')
    const primero = await procesarLoteWhatsApp(
      CAJERO_LAMPA,
      ['wamid.pago'],
      'ia',
    )
    expect(primero[0]?.resultado).toBe('registrada')
    const segundo = await procesarLoteWhatsApp(
      CAJERO_LAMPA,
      ['wamid.pago'],
      'ia',
    )
    expect(segundo[0]?.resultado).toBe('omitida')
    expect(segundo[0]?.motivo).toBe('ya_procesada')
    const cobros = await bd().collection(COLECCIONES.cobrosDelDia).get()
    expect(cobros.size).toBe(1)
    expect(cobros.docs[0]?.get('source')).toBe('whatsapp')
    expect(cobros.docs[0]?.get('sucursal')).toBe('lampa')
    expect(cobros.docs[0]?.get('paymentTime')).toBe(
      limaTimeHm(1_700_000_000 * 1000),
    )
    expect(cobros.docs[0]?.get('paymentTime')).not.toBe('')
  })

  it('quitar una foto de un cliente con varias deja la otra visible y el medio intacto', async () => {
    await recibirFotoWhatsApp(
      foto({
        mensajeId: 'wamid.cotiza',
        phoneNumberId: 'demo-phone-lampa',
        timestampUnix: 1_700_000_100,
      }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await recibirFotoWhatsApp(
      foto({
        mensajeId: 'wamid.pago',
        phoneNumberId: 'demo-phone-lampa',
        timestampUnix: 1_700_000_000,
      }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await marcarFotoWhatsApp(CAJERO_LAMPA, 'wamid.cotiza', 'no_es_pago')
    await marcarFotoWhatsApp(CAJERO_LAMPA, 'wamid.pago', 'es_pago')
    await quitarFotoWhatsApp(CAJERO_LAMPA, 'wamid.cotiza')
    const visibles = await listarFotosWhatsApp(CAJERO_LAMPA, {})
    expect(visibles.map((f) => f.id)).toEqual(['wamid.pago'])
    const docCotiza = await bd()
      .collection(COLECCIONES.whatsappFotos)
      .doc('wamid.cotiza')
      .get()
    expect(docCotiza.exists).toBe(true)
    expect(docCotiza.get('quitada')).toBe(true)
    const medio = await leerImagenFotoWhatsApp(CAJERO_LAMPA, 'wamid.cotiza')
    expect(medio.base64.length).toBeGreaterThan(8)
  })

  it('quitar la última foto visible saca al cliente del tablero y no borra el documento', async () => {
    await recibirFotoWhatsApp(
      foto({ mensajeId: 'wamid.unica', phoneNumberId: 'demo-phone-lampa' }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await quitarFotoWhatsApp(CAJERO_LAMPA, 'wamid.unica')
    const visibles = await listarFotosWhatsApp(CAJERO_LAMPA, {})
    expect(visibles.map((f) => f.id)).not.toContain('wamid.unica')
    const docFoto = await bd()
      .collection(COLECCIONES.whatsappFotos)
      .doc('wamid.unica')
      .get()
    expect(docFoto.exists).toBe(true)
    expect(docFoto.get('quitada')).toBe(true)
  })

  it('una foto quitada marcada como pago no entra al lote ni crea cobro', async () => {
    await recibirFotoWhatsApp(
      foto({ mensajeId: 'wamid.pago', phoneNumberId: 'demo-phone-lampa' }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await marcarFotoWhatsApp(CAJERO_LAMPA, 'wamid.pago', 'es_pago')
    await quitarFotoWhatsApp(CAJERO_LAMPA, 'wamid.pago')
    const resultado = await procesarLoteWhatsApp(
      CAJERO_LAMPA,
      ['wamid.pago'],
      'ia',
    )
    expect(resultado[0]?.resultado).toBe('omitida')
    expect(resultado[0]?.motivo).toBe('quitada')
    const cobros = await bd().collection(COLECCIONES.cobrosDelDia).get()
    expect(cobros.size).toBe(0)
    const docFoto = await bd()
      .collection(COLECCIONES.whatsappFotos)
      .doc('wamid.pago')
      .get()
    expect(docFoto.get('procesada')).not.toBe(true)
  })

  it('quitar dos veces la misma foto no falla y el documento sigue ahí', async () => {
    await recibirFotoWhatsApp(
      foto({ mensajeId: 'wamid.idem', phoneNumberId: 'demo-phone-lampa' }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await quitarFotoWhatsApp(CAJERO_LAMPA, 'wamid.idem')
    await quitarFotoWhatsApp(CAJERO_LAMPA, 'wamid.idem')
    const docFoto = await bd()
      .collection(COLECCIONES.whatsappFotos)
      .doc('wamid.idem')
      .get()
    expect(docFoto.exists).toBe(true)
    expect(docFoto.get('quitada')).toBe(true)
    const visibles = await listarFotosWhatsApp(CAJERO_LAMPA, {})
    expect(visibles.map((f) => f.id)).not.toContain('wamid.idem')
  })

  it('una foto procesada no se puede quitar', async () => {
    await recibirFotoWhatsApp(
      foto({ mensajeId: 'wamid.pago', phoneNumberId: 'demo-phone-lampa' }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await marcarFotoWhatsApp(CAJERO_LAMPA, 'wamid.pago', 'es_pago')
    const lote = await procesarLoteWhatsApp(CAJERO_LAMPA, ['wamid.pago'], 'ia')
    expect(lote[0]?.resultado).toBe('registrada')
    await expect(
      quitarFotoWhatsApp(CAJERO_LAMPA, 'wamid.pago'),
    ).rejects.toMatchObject({ codigo: 'peticion_invalida' })
    const visibles = await listarFotosWhatsApp(CAJERO_LAMPA, {})
    expect(visibles.map((f) => f.id)).toContain('wamid.pago')
    const docFoto = await bd()
      .collection(COLECCIONES.whatsappFotos)
      .doc('wamid.pago')
      .get()
    expect(docFoto.get('quitada')).not.toBe(true)
  })

  it('el jefe no puede quitar una foto', async () => {
    await recibirFotoWhatsApp(
      foto({ mensajeId: 'wamid.lampa', phoneNumberId: 'demo-phone-lampa' }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await expect(quitarFotoWhatsApp(JEFE, 'wamid.lampa')).rejects.toMatchObject(
      { codigo: 'rol_insuficiente' },
    )
    const visibles = await listarFotosWhatsApp(JEFE, {})
    expect(visibles.map((f) => f.id)).toContain('wamid.lampa')
  })

  it('el cajero de Paruro no quita una foto de Lampa', async () => {
    await recibirFotoWhatsApp(
      foto({ mensajeId: 'wamid.lampa', phoneNumberId: 'demo-phone-lampa' }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await expect(
      quitarFotoWhatsApp(CAJERO_PARURO, 'wamid.lampa'),
    ).rejects.toMatchObject({ codigo: 'rol_insuficiente' })
    const visibles = await listarFotosWhatsApp(CAJERO_LAMPA, {})
    expect(visibles.map((f) => f.id)).toContain('wamid.lampa')
    const docFoto = await bd()
      .collection(COLECCIONES.whatsappFotos)
      .doc('wamid.lampa')
      .get()
    expect(docFoto.get('quitada')).not.toBe(true)
  })

  it('el administrador quita una foto de Lampa', async () => {
    await recibirFotoWhatsApp(
      foto({ mensajeId: 'wamid.lampa', phoneNumberId: 'demo-phone-lampa' }),
      async () => ({ bytes: JPEG, mimeType: 'image/jpeg' }),
    )
    await quitarFotoWhatsApp(ADMIN, 'wamid.lampa')
    const visibles = await listarFotosWhatsApp(ADMIN, {})
    expect(visibles.map((f) => f.id)).not.toContain('wamid.lampa')
  })
})

describeConEmulador('reglas de whatsapp_fotos', () => {
  let entorno: RulesTestEnvironment

  beforeAll(async () => {
    entorno = await initializeTestEnvironment({
      projectId: 'demo-suitpay',
      firestore: {
        rules: readFileSync('firestore.rules', 'utf8'),
        host: EMULADOR.host,
        port: EMULADOR.puerto,
      },
    })
  })

  afterAll(async () => {
    await entorno.cleanup()
  })

  beforeEach(async () => {
    await entorno.clearFirestore()
    await entorno.withSecurityRulesDisabled(async (contexto) => {
      const db = contexto.firestore()
      await setDoc(doc(db, 'usuarios/cajero-lampa'), {
        rol: 'cajero',
        sucursal: 'lampa',
        activo: true,
      })
      await setDoc(doc(db, 'whatsapp_fotos/wamid.lampa'), {
        sucursal: 'lampa',
        estado: 'sin_revisar',
        telefono: '51900000001',
      })
      await setDoc(doc(db, 'whatsapp_fotos/wamid.paruro'), {
        sucursal: 'paruro',
        estado: 'sin_revisar',
      })
      await setDoc(doc(db, 'whatsapp_fotos/wamid.sin'), {
        sucursal: null,
        estado: 'sin_revisar',
      })
    })
  })

  it('el cajero de Lampa lee su foto y no la de Paruro ni la de sin tienda', async () => {
    const cajero = entorno
      .authenticatedContext('cajero-lampa', {
        rol: 'cajero',
        activo: true,
      })
      .firestore()
    await assertSucceeds(getDoc(doc(cajero, 'whatsapp_fotos/wamid.lampa')))
    await assertFails(getDoc(doc(cajero, 'whatsapp_fotos/wamid.paruro')))
    await assertFails(getDoc(doc(cajero, 'whatsapp_fotos/wamid.sin')))
  })

  it('el cliente no crea una foto ni cambia su sucursal', async () => {
    const cajero = entorno
      .authenticatedContext('cajero-lampa', {
        rol: 'cajero',
        activo: true,
      })
      .firestore()
    await assertFails(
      setDoc(doc(cajero, 'whatsapp_fotos/inventada'), {
        sucursal: 'lampa',
        estado: 'sin_revisar',
      }),
    )
    await assertFails(
      updateDoc(doc(cajero, 'whatsapp_fotos/wamid.lampa'), {
        sucursal: 'paruro',
      }),
    )
    await assertFails(
      updateDoc(doc(cajero, 'whatsapp_fotos/wamid.lampa'), {
        quitada: true,
      }),
    )
  })
})
