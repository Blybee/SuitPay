import { readFileSync } from 'node:fs'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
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
    const base = contexto.firestore()
    await setDoc(doc(base, 'usuarios/cajero-lampa'), {
      rol: 'cajero',
      sucursal: 'lampa',
      activo: true,
    })
    await setDoc(doc(base, 'usuarios/cajero-paruro'), {
      rol: 'cajero',
      sucursal: 'paruro',
      activo: true,
    })
    await setDoc(doc(base, 'vinculos_cobro/pago-lampa'), {
      paymentId: 'pago-lampa',
      sucursal: 'lampa',
      paymentDate: '2026-12-23',
      estado: 'propuesto',
      ventaPropuestaId: 'venta-1',
    })
  })
})

function como(
  uid: string,
  claims: { rol: string; activo: boolean; sucursal?: string },
) {
  return entorno.authenticatedContext(uid, claims).firestore()
}

describeConEmulador('reglas de vínculos de cobro', () => {
  it('el cajero de la sucursal lee el vínculo; el de la otra sucursal no', async () => {
    await assertSucceeds(
      getDoc(
        doc(
          como('cajero-lampa', {
            rol: 'cajero',
            activo: true,
            sucursal: 'lampa',
          }),
          'vinculos_cobro/pago-lampa',
        ),
      ),
    )
    await assertFails(
      getDoc(
        doc(
          como('cajero-paruro', {
            rol: 'cajero',
            activo: true,
            sucursal: 'paruro',
          }),
          'vinculos_cobro/pago-lampa',
        ),
      ),
    )
  })

  it('un vendedor no lee vínculos y nadie los escribe desde el cliente', async () => {
    await assertFails(
      getDoc(
        doc(
          como('vendedor-1', { rol: 'vendedor', activo: true }),
          'vinculos_cobro/pago-lampa',
        ),
      ),
    )
    const cajero = como('cajero-lampa', {
      rol: 'cajero',
      activo: true,
      sucursal: 'lampa',
    })
    await assertFails(
      setDoc(doc(cajero, 'vinculos_cobro/inventado'), {
        sucursal: 'lampa',
        estado: 'confirmado',
      }),
    )
    await assertFails(
      updateDoc(doc(cajero, 'vinculos_cobro/pago-lampa'), {
        estado: 'confirmado',
      }),
    )
  })
})
