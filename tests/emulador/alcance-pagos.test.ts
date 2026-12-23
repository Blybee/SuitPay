import { Timestamp } from 'firebase-admin/firestore'
import type { Firestore } from 'firebase-admin/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { bd } from '../../src/server/firebase/admin.ts'
import { listarPagosRecibidos } from '../../src/server/conciliacion/vinculos.ts'

const EMULADOR = { host: '127.0.0.1', puerto: 8080 }
const FECHA = '2026-04-07'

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

describeConEmulador('alcance de pagos recibidos', () => {
  let base: Firestore

  beforeAll(async () => {
    process.env['FIRESTORE_EMULATOR_HOST'] = `${EMULADOR.host}:${EMULADOR.puerto}`
    process.env['GOOGLE_CLOUD_PROJECT'] = 'demo-suitpay'
    base = bd()
    await base.collection('usuarios').doc('cajero-lampa-alcance').set({
      rol: 'cajero',
      sucursal: 'lampa',
      activo: true,
    })
    await base.collection('usuarios').doc('jefe-alcance').set({
      rol: 'jefe',
      sucursal: 'lampa',
      activo: true,
    })
    await base.collection('daily_payments').doc('pago-lampa-alcance').set({
      amount: 25,
      paymentMethod: 'yape',
      transactionCode: 'LAMPA-ALC',
      paymentTime: '10:02',
      paymentDate: FECHA,
      sucursal: 'lampa',
      source: 'yape_notif',
      createdAt: Timestamp.fromDate(new Date('2026-04-07T15:02:00.000Z')),
    })
    await base.collection('daily_payments').doc('pago-paruro-alcance').set({
      amount: 18,
      paymentMethod: 'plin',
      transactionCode: 'PARURO-ALC',
      paymentTime: '11:40',
      paymentDate: FECHA,
      sucursal: 'paruro',
      source: 'ocr',
      createdAt: Timestamp.fromDate(new Date('2026-04-07T16:40:00.000Z')),
    })
  })

  afterAll(async () => {
    if (!hayEmulador) return
    await Promise.all([
      base.collection('daily_payments').doc('pago-lampa-alcance').delete(),
      base.collection('daily_payments').doc('pago-paruro-alcance').delete(),
      base.collection('vinculos_cobro').doc('pago-lampa-alcance').delete(),
      base.collection('vinculos_cobro').doc('pago-paruro-alcance').delete(),
    ])
  })

  it('el cajero de Lampa no ve Paruro aunque pida esa sucursal', async () => {
    const listado = await listarPagosRecibidos(
      { uid: 'cajero-lampa-alcance', rol: 'cajero', nombre: 'Cajero' },
      { fecha: FECHA, sucursal: 'paruro' },
    )
    const codigos = listado.pagos.map((pago) => pago.codigo)
    expect(codigos).toContain('LAMPA-ALC')
    expect(codigos).not.toContain('PARURO-ALC')
    expect(listado.pagos.every((pago) => pago.sucursal === 'lampa')).toBe(true)
  })

  it('el jefe ve Lampa y Paruro, y el filtro Paruro deja fuera Lampa', async () => {
    const todas = await listarPagosRecibidos(
      { uid: 'jefe-alcance', rol: 'jefe', nombre: 'Jefe' },
      { fecha: FECHA },
    )
    const codigosTodas = todas.pagos.map((pago) => pago.codigo)
    expect(codigosTodas).toContain('LAMPA-ALC')
    expect(codigosTodas).toContain('PARURO-ALC')

    const paruro = await listarPagosRecibidos(
      { uid: 'jefe-alcance', rol: 'jefe', nombre: 'Jefe' },
      { fecha: FECHA, sucursal: 'paruro' },
    )
    const codigosParuro = paruro.pagos.map((pago) => pago.codigo)
    expect(codigosParuro).toContain('PARURO-ALC')
    expect(codigosParuro).not.toContain('LAMPA-ALC')
  })
})
