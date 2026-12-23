import { Timestamp } from 'firebase-admin/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  abrirCierreDelDia,
  guardarCierreDelDia,
  ventasDelSistemaParaCierre,
} from '../../src/server/escaner/cierre-caja.ts'
import type { ActorDeCaja } from '../../src/server/escaner/actor.ts'
import { bd, COLECCIONES } from '../../src/server/firebase/admin.ts'

const EMULADOR = { host: '127.0.0.1', puerto: 8080 }
const DIA = '2026-11-04'
const MANANA_LIMA = new Date('2026-11-04T15:00:00.000Z')

async function emuladorEscuchando(): Promise<boolean> {
  try {
    await fetch(`http://${EMULADOR.host}:${EMULADOR.puerto}/`)
    return true // pragma: allowlist secret
  } catch {
    return false // pragma: allowlist secret
  }
}

const hayEmulador = await emuladorEscuchando()

if (!hayEmulador) {
  console.warn(
    '\n  AVISO: ventas del cierre NO se verificó contra Firestore (sin emulador).\n',
  )
}

const describeConEmulador = describe.skipIf(!hayEmulador)

const cajeroLampa: ActorDeCaja = {
  uid: 'cajero-lampa-prueba',
  sucursal: 'lampa',
  esAdmin: false, // pragma: allowlist secret
}
const cajeroParuro: ActorDeCaja = {
  uid: 'cajero-paruro-prueba',
  sucursal: 'paruro',
  esAdmin: false, // pragma: allowlist secret
}

describeConEmulador.sequential(
  'ventas del cierre por sucursal del actor',
  () => {
    beforeAll(async () => {
      process.env['FIRESTORE_EMULATOR_HOST'] =
        `${EMULADOR.host}:${EMULADOR.puerto}`
      process.env['GOOGLE_CLOUD_PROJECT'] = 'demo-suitpay' // pragma: allowlist secret
      const base = bd()
      const lote = [
        ['vc-lampa-boleta', 'boleta', 'aceptado', 1250, 'lampa'],
        ['vc-lampa-factura', 'factura', 'aceptado', 3400, 'lampa'],
        ['vc-lampa-nota', 'nota_venta', 'enviado', 800, 'lampa'],
        ['vc-paruro-boleta', 'boleta', 'aceptado', 9900, 'paruro'],
        ['vc-lampa-anulado', 'boleta', 'anulado', 5000, 'lampa'],
        ['vc-lampa-guia', 'guia', 'aceptado', 2200, 'lampa'],
      ] as const
      await Promise.all(
        lote.map(([id, tipoDocumento, estado, total, local]) =>
          base
            .collection(COLECCIONES.comprobantes)
            .doc(id)
            .set({
              tipoDocumento,
              estado,
              total,
              local,
              emitidoEn: Timestamp.fromDate(MANANA_LIMA),
            }),
        ),
      )
    })

    afterAll(async () => {
      const base = bd()
      const ids = [
        'vc-lampa-boleta',
        'vc-lampa-factura',
        'vc-lampa-nota',
        'vc-paruro-boleta',
        'vc-lampa-anulado',
        'vc-lampa-guia',
      ]
      await Promise.all(
        ids.map((id) =>
          base.collection(COLECCIONES.comprobantes).doc(id).delete(),
        ),
      )
      await base
        .collection(COLECCIONES.cierresDeCaja)
        .doc('lampa_2026-11-02')
        .delete()
    })

    it('el cajero de Lampa no recibe las ventas de Paruro', async () => {
      const lampa = await ventasDelSistemaParaCierre(cajeroLampa, DIA)
      const paruro = await ventasDelSistemaParaCierre(cajeroParuro, DIA)
      expect(lampa).toBe(54.5)
      expect(paruro).toBe(99)
      expect(lampa).not.toBe(54.5 + 99)
    })

    it('un cierre ya guardado no se reemplaza con el total del sistema', async () => {
      await guardarCierreDelDia(cajeroLampa, DIA, {
        ventas: 18.5,
        caja: 10,
        efectivoDia: 0,
        gastos: [],
        pagosPendientes: [],
      })
      const abierto = await abrirCierreDelDia(cajeroLampa, DIA)
      expect(abierto.dia?.ventas).toBe(18.5)
      expect(abierto.ventasDelSistema).toBe(18.5)
      expect(abierto.dia?.ventas).not.toBe(54.5)
    })
  },
)
