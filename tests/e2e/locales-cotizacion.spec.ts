import { expect, test } from '@playwright/test'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import type { Firestore } from 'firebase-admin/firestore'
import { sembrarCatalogoDeVecinoE2E } from './ayudas-vecino.ts'
import { sembrarSesionDeVendedor, VENDEDOR_E2E } from './ayudas-sesion.ts'

const UID_LAMPA = VENDEDOR_E2E.uid
const UID_PARURO = 'vendedor-paruro-e2e'

let hayEmulador = !1
try {
  await fetch('http://127.0.0.1:9099/')
  hayEmulador = true
} catch {
  hayEmulador = !1
}

test('un vendedor de Lampa filtra cotizaciones y emite la de Paruro con su serie', async ({
  page,
}, info) => {
  test.skip(!hayEmulador, 'Requiere la Emulator Suite.')
  test.skip(info.project.name !== 'escritorio', 'El filtro se revisa en escritorio.')

  await sembrarEscenario()
  await sembrarSesionDeVendedor(page)
  await page.goto('/cotizaciones')

  const filtroLampa = page.locator('[data-filtro-local="lampa"]')
  await expect(filtroLampa).toHaveAttribute('aria-pressed', 'true', {
    timeout: 20_000,
  })
  await expect(page.getByText('Cliente Lampa')).toBeVisible()
  await expect(page.getByText('Cliente Paruro')).toHaveCount(0)

  await page.setViewportSize({ width: 1280, height: 800 })
  await page.screenshot({
    path: '/opt/cursor/artifacts/filtro-cotizaciones-1280.png',
  })
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.screenshot({
    path: '/opt/cursor/artifacts/filtro-cotizaciones-1366.png',
  })

  await page.locator('[data-filtro-local="paruro"]').click()
  await expect(page.getByText('Cliente Paruro')).toBeVisible()
  await page.getByRole('button', { name: /Cliente Paruro/ }).click()
  await page.getByRole('button', { name: 'Abrir en el pedido' }).click()
  await page.waitForURL(/\/$/, { timeout: 15_000 })

  await page.getByLabel('Tipo de documento').click()
  await page.getByRole('option', { name: /Nota de venta/ }).click()
  await page.getByRole('button', { name: 'Emitir', exact: true }).click()

  await expect
    .poll(async () => leerNotaEmitida(), { timeout: 20_000 })
    .toMatchObject({
      serie: 'NVL',
      local: 'lampa',
      vendedorId: UID_LAMPA,
    })

  const paruro = await leerSerie(`${UID_PARURO}__boleta`)
  expect(paruro?.ultimoNumero).toBe(3)

  await page.goto('/comprobantes')
  await page.getByRole('button', { name: 'Hoy', exact: true }).click()
  const tarjetaLampa = page.locator('[data-cierre-tarjeta="Lampa"]')
  await expect(tarjetaLampa).toBeVisible({ timeout: 15_000 })
  // 10 + 20 + 5 de la semilla, más 12.50 de la nota recién emitida.
  await expect(tarjetaLampa).toContainText('47.50')
  await expect(tarjetaLampa).toContainText('Boletas 10.00')
  await expect(tarjetaLampa).toContainText('Facturas 20.00')
  await expect(tarjetaLampa).toContainText('Notas 17.50')
  await expect(tarjetaLampa).not.toContainText('90.00')
  await expect(tarjetaLampa).not.toContainText('40.00')
  const sinLocal = page.locator('[data-cierre-tarjeta="Sin local"]')
  await expect(sinLocal).toContainText('7.00')
  await expect(sinLocal).toContainText('Boletas 7.00')
  await expect(page.getByText('Cliente Paruro')).toBeVisible()
  await expect(page.locator('[data-cierre-local="lampa"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  await page.locator('[data-cierre-local="paruro"]').click()
  const tarjetaParuro = page.locator('[data-cierre-tarjeta="Paruro"]')
  await expect(tarjetaParuro).toContainText('40.00')
  await expect(tarjetaParuro).toContainText('Boletas 40.00')
  await expect(tarjetaParuro).not.toContainText('47.50')
  await page.locator('[data-cierre-local="lampa"]').click()
  await expect(tarjetaLampa).toContainText('47.50')

  await page.setViewportSize({ width: 1280, height: 900 })
  await page.screenshot({
    path: '/opt/cursor/artifacts/cierre-por-local-1280.png',
  })
  await page.setViewportSize({ width: 1366, height: 900 })
  await page.screenshot({
    path: '/opt/cursor/artifacts/cierre-por-local-1366.png',
  })
})

function proyectoDelEmulador(): string {
  const proyecto =
    process.env['GCLOUD_PROJECT'] ?? process.env['GOOGLE_CLOUD_PROJECT']
  if (proyecto === undefined || proyecto.length === 0) {
    throw new Error('Falta el proyecto del emulador.')
  }
  return proyecto
}

function abrir() {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  const proyecto = proyectoDelEmulador()
  process.env['GOOGLE_CLOUD_PROJECT'] = proyecto
  return initializeApp(
    { projectId: proyecto },
    `e2e-local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  )
}

async function sembrarEscenario(): Promise<void> {
  await sembrarCatalogoDeVecinoE2E()
  const aplicacion = abrir()
  try {
    const base = getFirestore(aplicacion)
    const ahora = Timestamp.now()
    await base.collection('usuarios').doc(UID_LAMPA).set({
      nombre: 'Vendedor Lampa',
      rol: 'vendedor',
      activo: true,
    })
    await base.collection('usuarios').doc(UID_PARURO).set({
      nombre: 'Vendedor Paruro',
      rol: 'vendedor',
      activo: true,
    })
    await sembrarSerie(base, UID_LAMPA, 'boleta', 'B0LA', 'lampa', 'est-lampa', 7)
    await sembrarSerie(base, UID_LAMPA, 'factura', 'F0LA', 'lampa', 'est-lampa', 2)
    await sembrarSerie(base, UID_PARURO, 'boleta', 'B0PA', 'paruro', 'est-paruro', 3)
    await sembrarSerie(base, UID_PARURO, 'factura', 'F0PA', 'paruro', 'est-paruro', 1)

    const linea = {
      codigo: 'TUB-PVC-12',
      descripcion: 'TUBO PVC 1/2 PULGADA X 3M',
      unidad: 'UND',
      cantidad: 1,
      precio: 1_250,
    }
    await base.collection('cotizaciones').doc('cot-e2e-lampa').set({
      numero: 501,
      estado: 'pendiente',
      canal: 'general',
      cliente: {
        tipoDocumento: 'DNI',
        numeroDocumento: '11111111',
        denominacion: 'Cliente Lampa',
      },
      lineas: [linea],
      total: 1_250,
      generacionPedido: 0,
      creadoPor: UID_LAMPA,
      creadoEn: ahora,
      actualizadoEn: ahora,
      local: 'lampa',
      establecimientoId: 'est-lampa',
    })
    await base.collection('cotizaciones').doc('cot-e2e-paruro').set({
      numero: 502,
      estado: 'pendiente',
      canal: 'general',
      cliente: {
        tipoDocumento: 'DNI',
        numeroDocumento: '22222222',
        denominacion: 'Cliente Paruro',
      },
      lineas: [linea],
      total: 1_250,
      generacionPedido: 0,
      creadoPor: UID_PARURO,
      creadoEn: ahora,
      actualizadoEn: ahora,
      local: 'paruro',
      establecimientoId: 'est-paruro',
    })

    await sembrarVenta(base, 'e2e-lampa-bol', 'boleta', 'B0LA', 11, 1000, 'lampa')
    await sembrarVenta(base, 'e2e-lampa-fac', 'factura', 'F0LA', 4, 2000, 'lampa')
    await sembrarVenta(base, 'e2e-lampa-nv', 'nota_venta', 'NVL', 9, 500, 'lampa')
    await sembrarVenta(
      base,
      'e2e-lampa-anulada',
      'boleta',
      'B0LA',
      12,
      9000,
      'lampa',
      'anulado',
    )
    await sembrarVenta(base, 'e2e-paruro-bol', 'boleta', 'B0PA', 8, 4000, 'paruro')
    await sembrarVenta(base, 'e2e-sin-local', 'boleta', 'B000', 1, 700, null)
  } finally {
    await deleteApp(aplicacion)
  }
}

async function sembrarSerie(
  base: Firestore,
  uid: string,
  tipo: string,
  serie: string,
  local: string,
  establecimientoId: string,
  ultimoNumero: number,
): Promise<void> {
  await base.collection('series').doc(`${uid}__${tipo}`).set({
    serie,
    tipoDocumento: tipo,
    vendedorId: uid,
    numeroInicial: 1,
    ultimoNumero,
    ultimoNumeroConfirmado: ultimoNumero,
    activa: true,
    serieIdEnProveedor: null,
    establecimientoId,
    local,
  })
}

async function sembrarVenta(
  base: Firestore,
  id: string,
  tipo: string,
  serie: string,
  numero: number,
  total: number,
  local: string | null,
  estado = 'aceptado',
): Promise<void> {
  await base.collection('comprobantes').doc(id).set({
    estado,
    tipoDocumento: tipo,
    serie,
    numero,
    cliente: null,
    lineas: [],
    total,
    condicionPago: {
      tipo: 'contado',
      fechaVencimiento: null,
      estadoCobro: 'no_aplica',
    },
    medioPago: null,
    vendedorId: UID_LAMPA,
    local,
    emitidoEn: Timestamp.now(),
    proveedor: null,
    cotizacionId: null,
    capturaId: null,
    contacto: null,
    intentos: [],
    anulacion: null,
  })
}

async function leerNotaEmitida(): Promise<Record<string, unknown> | null> {
  const aplicacion = abrir()
  try {
    const base = getFirestore(aplicacion)
    const pagina = await base
      .collection('comprobantes')
      .where('cotizacionId', '==', 'cot-e2e-paruro')
      .limit(1)
      .get()
    const doc = pagina.docs[0]
    if (doc === undefined) return null
    const datos = doc.data()
    return {
      serie: datos['serie'],
      local: datos['local'],
      vendedorId: datos['vendedorId'],
      numero: datos['numero'],
    }
  } finally {
    await deleteApp(aplicacion)
  }
}

async function leerSerie(
  id: string,
): Promise<{ ultimoNumero?: number } | null> {
  const aplicacion = abrir()
  try {
    const base = getFirestore(aplicacion)
    const doc = await base.collection('series').doc(id).get()
    if (!doc.exists) return null
    return { ultimoNumero: doc.data()?.['ultimoNumero'] as number }
  } finally {
    await deleteApp(aplicacion)
  }
}
