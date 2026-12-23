import { afterEach, describe, expect, it } from 'vitest'
import { cargadorInternoWhatsAppPermitido } from '../../../src/server/whatsapp/secretos.ts'

const NODE_ENV = process.env.NODE_ENV
const EMULADOR = process.env.FIRESTORE_EMULATOR_HOST

afterEach(() => {
  if (NODE_ENV === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = NODE_ENV
  if (EMULADOR === undefined) delete process.env.FIRESTORE_EMULATOR_HOST
  else process.env.FIRESTORE_EMULATOR_HOST = EMULADOR
})

describe('cargador interno de WhatsApp', () => {
  it('en producción no se permite aunque el emulador esté definido', () => {
    process.env.NODE_ENV = 'production'
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
    expect(cargadorInternoWhatsAppPermitido()).toBe(false) // pragma: allowlist secret
  })

  it('fuera de producción el emulador sí permite el cargador', () => {
    process.env.NODE_ENV = 'development'
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
    expect(cargadorInternoWhatsAppPermitido()).toBe(true)
  })
})
