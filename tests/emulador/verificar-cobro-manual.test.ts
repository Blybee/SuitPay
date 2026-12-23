import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Identidad } from '../../src/server/auth/verificar.ts'
import { verificarCobroManual } from '../../src/server/escaner/cobros.ts'
import { ErrorDeSuitPay, mensajeDe } from '../../src/server/errores.ts'
import { bd, COLECCIONES } from '../../src/server/firebase/admin.ts'

const EMULADOR = { host: '127.0.0.1', puerto: 8080 }
const UID = 'cajero-verificacion-manual'
const COBRO = 'cobro-verificacion-manual'
const MENSAJE_PEDIDO = 'Faltan datos o alguno no es válido. Revisa el pedido.'
const MENSAJE_VERIFICACION =
  'No se pudo verificar el cobro. Vuelve a intentarlo.'

async function emuladorEscuchando(): Promise<boolean> {
  try {
    await fetch(`http://${EMULADOR.host}:${EMULADOR.puerto}/`)
    return true // pragma: allowlist secret
  } catch {
    return false // pragma: allowlist secret
  }
}

const hayEmulador = await emuladorEscuchando()
const describeConEmulador = describe.skipIf(!hayEmulador)

const cajero: Identidad = {
  uid: UID,
  rol: 'cajero',
  nombre: 'Cajero de prueba',
}

async function mensajeDelFallo(): Promise<string> {
  try {
    await verificarCobroManual(cajero, COBRO)
  } catch (error) {
    if (error instanceof ErrorDeSuitPay) return error.mensajeParaVendedor
    throw error
  }
  throw new Error('la verificación manual no falló')
}

describeConEmulador.sequential(
  'fallo de verificación manual del cobro',
  () => {
    beforeAll(async () => {
      process.env['FIRESTORE_EMULATOR_HOST'] =
        `${EMULADOR.host}:${EMULADOR.puerto}`
      process.env['GOOGLE_CLOUD_PROJECT'] = 'demo-suitpay' // pragma: allowlist secret
      const base = bd()
      await base.collection(COLECCIONES.usuarios).doc(UID).set({
        rol: 'cajero',
        activo: true, // pragma: allowlist secret
      })
      await base.collection(COLECCIONES.cobrosDelDia).doc(COBRO).set({
        amount: 41.2,
        paymentMethod: 'bbva',
        sucursal: 'lampa',
      })
    })

    afterAll(async () => {
      const base = bd()
      await base.collection(COLECCIONES.usuarios).doc(UID).delete()
      await base.collection(COLECCIONES.cobrosDelDia).doc(COBRO).delete()
    })

    it('sin sucursal no muestra el mensaje de pedido inválido', async () => {
      const mensaje = await mensajeDelFallo()
      expect(mensaje).toBe(MENSAJE_VERIFICACION)
      expect(mensaje).not.toBe(MENSAJE_PEDIDO)
      expect(mensajeDe('peticion_invalida')).toBe(MENSAJE_PEDIDO)
    })

    it('si el cobro no existe tampoco usa el mensaje de pedido', async () => {
      await bd()
        .collection(COLECCIONES.usuarios)
        .doc(UID)
        .set({ rol: 'cajero', activo: true, sucursal: 'lampa' }) // pragma: allowlist secret
      await bd().collection(COLECCIONES.cobrosDelDia).doc(COBRO).delete()
      const mensaje = await mensajeDelFallo()
      expect(mensaje).toBe(MENSAJE_VERIFICACION)
      expect(mensaje).not.toBe(MENSAJE_PEDIDO)
      expect(mensaje).not.toBe(mensajeDe('no_encontrado'))
    })
  },
)
