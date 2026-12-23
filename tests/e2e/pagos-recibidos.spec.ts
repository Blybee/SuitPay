import { randomUUID } from 'node:crypto'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { expect, test } from '@playwright/test'
import { comienzoDelDiaEnLima } from '../../src/domain/anulacion/ventana.ts'
import { limaDateString } from '../../src/domain/escaner/fecha-lima.ts'
import { CAJERO_E2E, entrarComoCajeroE2E } from './ayudas-sesion.ts'

async function sembrarPagosDeCaja(): Promise<{
  readonly codigoYape: string
  readonly codigoPlin: string
  readonly pagador: string
  readonly numeroYape: number
  readonly numeroPlin: number
}> {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = '127.0.0.1:9099'
  const aplicacion = initializeApp(
    { projectId: 'demo-suitpay' },
    `e2e-pagos-${randomUUID()}`,
  )
  const fecha = limaDateString(Date.now())
  const marca = randomUUID().slice(0, 8)
  const pagoYape = `pago-yape-${marca}`
  const pagoPlin = `pago-plin-${marca}`
  const ventaYape = `venta-yape-${marca}`
  const ventaPlin = `venta-plin-${marca}`
  const codigoYape = `YAPE${marca}`
  const codigoPlin = `PLIN${marca}`
  const pagador = `Ana ${marca}`
  const numeroYape = (parseInt(marca.slice(0, 4), 16) % 7000) + 1000
  const numeroPlin = numeroYape + 1
  const totalYape = 3000 + (parseInt(marca.slice(0, 2), 16) % 200)
  const totalPlin = 4000 + (parseInt(marca.slice(2, 4), 16) % 200)
  const diez = new Date(comienzoDelDiaEnLima(fecha).getTime() + 10 * 60 * 60_000)
  const diezDos = new Date(diez.getTime() + 2 * 60_000)
  try {
    const base = getFirestore(aplicacion)
    await base.collection('usuarios').doc(CAJERO_E2E.uid).set({
      nombre: 'Cajero',
      correo: CAJERO_E2E.correo,
      rol: 'cajero',
      activo: true,
      sucursal: 'lampa',
      seriesAsignadas: [],
    })
    await base.collection('comprobantes').doc(ventaYape).set({
      estado: 'aceptado',
      tipoDocumento: 'nota_venta',
      serie: 'NVL',
      numero: numeroYape,
      total: totalYape,
      local: 'lampa',
      condicionPago: { tipo: 'contado', estadoCobro: 'no_aplica' },
      medioPago: { medio: 'yape', montoRecibido: totalYape },
      emitidoEn: Timestamp.fromDate(diez),
      vendedorId: 'vendedor-demo',
    })
    await base.collection('comprobantes').doc(ventaPlin).set({
      estado: 'aceptado',
      tipoDocumento: 'nota_venta',
      serie: 'NVL',
      numero: numeroPlin,
      total: totalPlin,
      local: 'lampa',
      condicionPago: { tipo: 'contado', estadoCobro: 'no_aplica' },
      medioPago: { medio: 'plin', montoRecibido: totalPlin },
      emitidoEn: Timestamp.fromDate(diezDos),
      vendedorId: 'vendedor-demo',
    })
    await base.collection('daily_payments').doc(pagoYape).set({
      amount: totalYape / 100,
      paymentMethod: 'yape',
      transactionCode: codigoYape,
      paymentTime: '10:02',
      paymentDate: fecha,
      sucursal: 'lampa',
      source: 'yape_notif',
      payerName: pagador,
      yapeVerification: 'confirmada',
      createdAt: Timestamp.fromDate(diezDos),
    })
    await base.collection('vinculos_cobro').doc(pagoYape).delete()
    await base.collection('vinculos_cobro').doc(pagoPlin).delete()
    await base.collection('daily_payments').doc(pagoPlin).set({
      amount: totalPlin / 100,
      paymentMethod: 'plin',
      transactionCode: codigoPlin,
      paymentTime: '11:40',
      paymentDate: fecha,
      sucursal: 'lampa',
      source: 'ocr',
      createdAt: Timestamp.fromDate(
        new Date(comienzoDelDiaEnLima(fecha).getTime() + 11 * 60 * 60_000 + 40 * 60_000),
      ),
    })
  } finally {
    await deleteApp(aplicacion)
  }
  return { codigoYape, codigoPlin, pagador, numeroYape, numeroPlin }
}

test('el cajero ve un pago, confirma la propuesta y vincula a mano', async ({
  page,
}) => {
  const sembrado = await sembrarPagosDeCaja()
  await entrarComoCajeroE2E(page)
  await page.goto('/scanner/pagos')
  await expect(
    page.getByRole('heading', { name: 'Pagos recibidos' }),
  ).toBeVisible()
  await page.getByLabel('Buscar').fill(sembrado.codigoYape)
  const filaYape = page.getByRole('row').filter({ hasText: sembrado.codigoYape })
  await expect(filaYape.getByText(sembrado.pagador)).toBeVisible()
  await expect(filaYape.getByText(`NVL-${sembrado.numeroYape}`)).toBeVisible()
  const confirmar = filaYape.getByRole('button', { name: 'Confirmar' })
  await confirmar.scrollIntoViewIfNeeded()
  await confirmar.click()
  await expect(filaYape.getByText('vinculado')).toBeVisible({ timeout: 10_000 })

  await page.getByLabel('Buscar').fill(sembrado.codigoPlin)
  const filaPlin = page.getByRole('row').filter({ hasText: sembrado.codigoPlin })
  await filaPlin.getByRole('button', { name: 'Vincular' }).scrollIntoViewIfNeeded()
  await filaPlin.getByRole('button', { name: 'Vincular' }).click()
  await filaPlin.getByRole('combobox', { name: 'Venta' }).click()
  await page
    .getByRole('listbox')
    .getByRole('option', { name: new RegExp(`NVL-${sembrado.numeroPlin}`) })
    .click()
  await filaPlin.getByRole('button', { name: 'Guardar' }).click()
  await expect(filaPlin.getByText('vinculado')).toBeVisible({ timeout: 10_000 })
  await expect(
    filaPlin.getByText(`NVL-${sembrado.numeroPlin}`, { exact: true }),
  ).toBeVisible()
})
