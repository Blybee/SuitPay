import { readFileSync } from 'node:fs'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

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

let entorno: RulesTestEnvironment

const CAJERO = { rol: 'cajero', activo: true }
const VENDEDOR = { rol: 'vendedor', activo: true }
const ADMIN = { rol: 'administrador', activo: true }
const JEFE = { rol: 'jefe', activo: true }

beforeAll(async () => {
  if (!hayEmulador) return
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
  if (!hayEmulador) return
  await entorno.cleanup()
})

beforeEach(async () => {
  if (!hayEmulador) return
  await entorno.clearFirestore()
  await entorno.withSecurityRulesDisabled(async (contexto) => {
    await setDoc(doc(contexto.firestore(), 'daily_payments/cobro-1'), {
      amount: 15,
      paymentDate: '2026-12-23',
      source: 'ocr',
      sucursal: 'lampa',
    })
    await setDoc(doc(contexto.firestore(), 'yape_pending/p1'), {
      status: 'waiting',
      amount: 15,
      sucursal: 'lampa',
    })
    await setDoc(doc(contexto.firestore(), 'yape_devices/caja-yape-1'), {
      tokenHash: 'abc',
      active: true,
    })
  })
})

function como(uid: string, claims: { rol: string; activo: boolean }) {
  return entorno.authenticatedContext(uid, claims).firestore()
}

describeConEmulador('reglas del escáner de cobros', () => {
  it('cajero, admin y jefe leen daily_payments; el vendedor no', async () => {
    await assertSucceeds(getDoc(doc(como('cajero-1', CAJERO), 'daily_payments/cobro-1')))
    await assertSucceeds(getDoc(doc(como('admin-1', ADMIN), 'daily_payments/cobro-1')))
    await assertSucceeds(getDoc(doc(como('jefe-1', JEFE), 'daily_payments/cobro-1')))
    await assertFails(getDoc(doc(como('vendedor-1', VENDEDOR), 'daily_payments/cobro-1')))
  })

  it('nadie crea, pisa ni borra un cobro desde el cliente, ni forja yape_notif', async () => {
    const cajero = como('cajero-1', CAJERO)
    await assertFails(
      setDoc(doc(cajero, 'daily_payments/inventado'), {
        amount: 99,
        source: 'yape_notif',
        expiresAt: new Date(),
      }),
    )
    await assertFails(
      updateDoc(doc(cajero, 'daily_payments/cobro-1'), {
        amount: 1,
        source: 'yape_notif',
      }),
    )
    await assertFails(deleteDoc(doc(cajero, 'daily_payments/cobro-1')))
    await assertFails(
      setDoc(doc(como('admin-1', ADMIN), 'daily_payments/otro'), {
        amount: 10,
        source: 'ocr',
      }),
    )
  })

  it('el cajero lee yape_pending y no lee el hash del dispositivo', async () => {
    await assertSucceeds(getDoc(doc(como('cajero-1', CAJERO), 'yape_pending/p1')))
    await assertFails(getDoc(doc(como('cajero-1', CAJERO), 'yape_devices/caja-yape-1')))
    await assertSucceeds(getDoc(doc(como('admin-1', ADMIN), 'yape_devices/caja-yape-1')))
    await assertFails(
      setDoc(doc(como('cajero-1', CAJERO), 'yape_pending/p2'), {
        status: 'waiting',
      }),
    )
  })
})
