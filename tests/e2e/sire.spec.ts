import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import {
  entrarComoAdministradorE2E,
  entrarComoJefeE2E,
} from './ayudas-sesion.ts'

/**
 * Datos de ejemplo, con la forma del anexo del RVIE. No son una propuesta real.
 */
const PROPUESTA_EJEMPLO = readFileSync(
  'tests/fixtures/sire/rvie-ejemplo.txt',
  'utf8',
)
const CLAVE_SOL = 'CLAVE-SOL-E2E-NO-DEBE-VOLVER'
const CLIENT_SECRET = 'secret-e2e-no-volver'

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1280, height: 720 } })

test('el menú SIRE solo lo ve el administrador', async ({ browser }) => {
  const jefe = await browser.newContext({
    viewport: { width: 1280, height: 720 },
  })
  const paginaJefe = await jefe.newPage()
  await entrarComoJefeE2E(paginaJefe)
  await paginaJefe.goto('/administracion')
  await expect(paginaJefe.getByRole('link', { name: 'SIRE' })).toHaveCount(0)
  await paginaJefe.goto('/administracion/sire')
  await expect(paginaJefe).toHaveURL(/\/fichaje$/, { timeout: 15_000 })
  await jefe.close()

  const admin = await browser.newContext({
    viewport: { width: 1280, height: 720 },
  })
  const pagina = await admin.newPage()
  await entrarComoAdministradorE2E(pagina)
  const enlace = pagina.getByRole('link', { name: 'SIRE' })
  await expect(enlace).toBeVisible()
  await enlace.scrollIntoViewIfNeeded()
  await pagina.screenshot({
    path: '/opt/cursor/artifacts/sire-menu.png',
    fullPage: true,
  })
  await pagina.getByRole('link', { name: 'SIRE' }).click()
  await expect(pagina.getByRole('tab', { name: 'Ventas (RVIE)' })).toBeVisible()
  await expect(
    pagina.getByRole('tab', { name: 'Credenciales SOL' }),
  ).toBeVisible()
  await admin.close()
})

test('las credenciales se guardan y la respuesta no trae el valor', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const respuestas: string[] = []
  page.on('response', (respuesta) => {
    void respuesta.text().then(
      (cuerpo) => {
        respuestas.push(cuerpo)
      },
      () => undefined,
    )
  })

  await entrarComoAdministradorE2E(page)
  await page.goto('/administracion/sire')
  await page.getByRole('tab', { name: 'Credenciales SOL' }).click()
  await expect(
    page.getByRole('button', { name: 'Probar conexión' }),
  ).toBeDisabled()
  await page.getByLabel('Usuario SOL').fill('USUARIOE2E')
  await page.getByLabel('Clave SOL').fill(CLAVE_SOL)
  await page.getByLabel('Client id').fill('client-id-e2e-0001')
  await page.getByLabel('Client secret').fill(CLIENT_SECRET)
  const respuestaGuardado = page.waitForResponse((respuesta) => {
    if (respuesta.request().method() !== 'POST') return false // pragma: allowlist secret
    const id = respuesta.url().split('/_serverFn/')[1] ?? ''
    return Buffer.from(id, 'base64')
      .toString('utf8')
      .includes('guardarCredencialesSireFn')
  })
  await page.getByRole('button', { name: 'Guardar' }).click()
  const cuerpo = await (await respuestaGuardado).text()
  expect(cuerpo).toContain('configurada')
  expect(cuerpo).not.toContain(CLAVE_SOL)
  expect(cuerpo).not.toContain(CLIENT_SECRET)
  await expect(page.getByTestId('estado-credenciales')).toContainText(
    'Configurada',
  )
  // No se pulsa: la semilla usa el RUC de la empresa y esta VM no llama a SUNAT con él.
  await expect(
    page.getByRole('button', { name: 'Probar conexión' }),
  ).toBeEnabled()
  await expect(page.getByLabel('Clave SOL')).toHaveValue('')
  await expect(page.getByLabel('Client secret')).toHaveValue('')
  await expect(page.getByText(CLAVE_SOL)).toHaveCount(0)
  await expect(page.getByText(CLIENT_SECRET)).toHaveCount(0)

  const eco = respuestas.filter(
    (texto) => texto.includes(CLAVE_SOL) || texto.includes(CLIENT_SECRET),
  )
  expect(eco).toEqual([])
  await page.screenshot({
    path: '/opt/cursor/artifacts/sire-credenciales.png',
    fullPage: true,
  })
})

test('un cruce con diferencias muestra los avisos', async ({ page }) => {
  await sembrarComprobantesDeEjemplo()
  await entrarComoAdministradorE2E(page)
  await page.goto('/administracion/sire')
  await page.getByLabel('Periodo').fill('2026-03')
  await page.locator('input[type="file"]').setInputFiles({
    name: 'propuesta-ejemplo.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(PROPUESTA_EJEMPLO),
  })
  await expect(page.getByText(/Se cruzaron/)).toBeVisible({ timeout: 20_000 })
  await expect(
    page.getByRole('button', { name: /^\d+ con diferencias?$/ }),
  ).toBeVisible()
  await page.getByLabel('Buscar').fill('serie')
  await expect(page.getByText(/0 de \d+ comprobantes/)).toBeVisible()
  await page.getByLabel('Buscar').fill('')
  await page.getByRole('tab', { name: 'Diferencias del cruce' }).click()
  await expect(
    page.locator('button:text-is("F001-15"):visible').first(),
  ).toBeVisible()
  await expect(page.locator('button:text-is("B001-9"):visible')).toBeVisible()
  await expect(page.locator('button:text-is("B001-3"):visible')).toBeVisible()
  await expect(page.locator(':text-is("IGV"):visible').first()).toBeVisible()
  await expect(
    page
      .getByText(/S\/\s*19\.00/)
      .filter({ visible: true }) // pragma: allowlist secret
      .first(),
  ).toBeVisible()
  await expect(
    page
      .getByText(/S\/\s*18\.00/)
      .filter({ visible: true }) // pragma: allowlist secret
      .first(),
  ).toBeVisible()
  await page.locator('button:text-is("F001-15"):visible').first().click()
  await expect(page.getByLabel('Buscar')).toHaveValue('F001-15')
  await expect(page.getByRole('button', { name: 'B001-9' })).toHaveCount(0)
  await page.screenshot({
    path: '/opt/cursor/artifacts/sire-avisos.png',
    fullPage: true,
  })
})

test('el vacío no duplica el conteo y Credenciales queda centrada', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await entrarComoAdministradorE2E(page)
  await page.goto('/administracion/sire')
  await page.getByLabel('Periodo').fill('2020-01')
  const vacio = page.getByText('Sube el archivo de propuesta o pídela a SUNAT.')
  const alertaLectura = page.getByRole('alert')
  await expect(vacio.or(alertaLectura)).toBeVisible()
  if (await alertaLectura.isVisible()) {
    await page.getByRole('button', { name: 'Reintentar' }).click()
  }
  await expect(vacio).toBeVisible()
  await expect(
    page.getByText(
      'Cruza la propuesta de SUNAT con lo emitido aquí. SuitPay no declara ni sube el registro.',
    ),
  ).toHaveCount(0)
  const titulo = page.getByRole('heading', { name: 'SIRE', level: 1 })
  await expect(titulo).toHaveClass(/sr-only/)
  const cajaTitulo = await titulo.boundingBox()
  expect(cajaTitulo?.width ?? 99).toBeLessThanOrEqual(1)
  expect(cajaTitulo?.height ?? 99).toBeLessThanOrEqual(1)
  await expect(page.getByTestId('conteo')).toHaveCount(0)
  await expect(page.getByTestId('resumen-cruce')).toHaveCount(0)

  const controles = page.getByTestId('controles-sire')
  await expect(controles.getByRole('tablist')).toBeVisible()
  await expect(controles.getByLabel('Periodo')).toBeVisible()
  await expect(controles.getByLabel('Buscar')).toBeVisible()

  await afirmarMismaFila(page, [
    page.getByLabel('Periodo'),
    page.getByLabel('Buscar'),
    page.getByText('Subir propuesta', { exact: true }),
    page.getByRole('button', { name: 'Exportar ZIP' }),
    page.getByRole('button', { name: 'Pedir a SUNAT' }),
  ])
  await page.setViewportSize({ width: 1366, height: 768 })
  await afirmarMismaFila(page, [
    page.getByLabel('Periodo'),
    page.getByLabel('Buscar'),
    page.getByRole('button', { name: 'Pedir a SUNAT' }),
  ])
  await afirmarSinDesborde(page)

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('tab', { name: 'Compras (RCE)' }).click()
  await expect(
    page.getByText('Sube el archivo de propuesta o pídela a SUNAT.'),
  ).toBeVisible()
  await expect(page.getByTestId('conteo')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Agregar proveedor' }),
  ).toBeVisible()

  await page.getByRole('tab', { name: 'Diferencias del cruce' }).click()
  const diferencias = page.getByRole('region', {
    name: 'Diferencias del cruce',
  })
  await expect(diferencias.getByRole('status')).toHaveText(
    'Sin diferencias en este periodo.',
  )
  await expect(page.getByText('Sin diferencias', { exact: true })).toHaveCount(
    0,
  )
  await expect(page.getByTestId('conteo')).toHaveCount(0)
  await afirmarMismaFila(page, [
    page.getByLabel('Periodo'),
    page.getByLabel('Libro'),
    page.getByLabel('Tipo de aviso'),
    page.getByLabel('Buscar'),
  ])

  await page.getByRole('tab', { name: 'Credenciales SOL' }).click()
  const credenciales = page.getByRole('region', { name: 'Credenciales SOL' })
  await expect(page.getByTestId('estado-credenciales')).toBeVisible()
  await expect(credenciales.getByRole('alert')).toHaveCount(0)
  await expect(controles.getByRole('tablist')).toBeVisible()
  await expect(controles.getByLabel('Periodo')).toHaveCount(0)
  const superficie = page.getByTestId('superficie-credenciales')
  await expect(superficie.getByLabel('Usuario SOL')).toBeVisible()
  await expect(superficie.getByText(/En SOL, la URI es/)).toBeVisible()
  await afirmarCentrada(
    page,
    page.getByRole('region', { name: 'Credenciales SOL' }),
  )

  await page.route('**/_serverFn/**', async (ruta) => {
    const id = ruta.request().url().split('/_serverFn/')[1]?.split('?')[0] ?? ''
    let nombre = ''
    try {
      nombre = Buffer.from(decodeURIComponent(id), 'base64').toString('utf8')
    } catch {
      nombre = ''
    }
    if (nombre.includes('verCredencialesSireFn')) {
      await ruta.abort('failed')
      return
    }
    await ruta.continue()
  })
  await page.reload()
  await page.getByRole('tab', { name: 'Credenciales SOL' }).click()
  const alerta = page.getByRole('alert')
  await expect(alerta).toContainText('No se pudieron leer las credenciales')
  await expect(alerta.getByRole('button', { name: 'Reintentar' })).toBeVisible()
  await afirmarCentrada(
    page,
    page.getByRole('region', { name: 'Credenciales SOL' }),
  )
  await afirmarCentrada(page, alerta)
  await page.setViewportSize({ width: 390, height: 844 })
  await afirmarSinDesborde(page)
  await afirmarTablistCabe(page)
  await page.getByRole('tab', { name: 'Ventas (RVIE)' }).click()
  await afirmarTablistCabe(page)
})

async function afirmarMismaFila(
  page: Page,
  controles: readonly Locator[],
): Promise<void> {
  const alturas: number[] = []
  for (const control of controles) {
    const caja = await control.boundingBox()
    expect(caja).not.toBeNull()
    alturas.push(caja?.y ?? 0)
  }
  expect(Math.max(...alturas) - Math.min(...alturas)).toBeLessThan(16)
  await afirmarSinDesborde(page)
}

async function afirmarTablistCabe(page: Page): Promise<void> {
  const tablist = page.getByRole('tablist', { name: 'Secciones SIRE' })
  const medida = await tablist.evaluate((nodo) => ({
    scroll: nodo.scrollWidth,
    client: nodo.clientWidth,
  }))
  expect(
    medida.scroll,
    `tablist recortado: scrollWidth ${medida.scroll} > clientWidth ${medida.client}`,
  ).toBeLessThanOrEqual(medida.client)
  const caja = await tablist.boundingBox()
  expect(caja).not.toBeNull()
  for (const nombre of [
    'Ventas (RVIE)',
    'Compras (RCE)',
    'Diferencias del cruce',
    'Credenciales SOL',
  ]) {
    const tab = await page.getByRole('tab', { name: nombre }).boundingBox()
    expect(tab).not.toBeNull()
    if (caja === null || tab === null) return
    expect(tab.x).toBeGreaterThanOrEqual(caja.x - 1)
    expect(tab.x + tab.width).toBeLessThanOrEqual(caja.x + caja.width + 1)
  }
}

async function afirmarSinDesborde(page: Page): Promise<void> {
  const medida = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }))
  expect(medida.scroll).toBeLessThanOrEqual(medida.inner)
}

async function afirmarCentrada(page: Page, objetivo: Locator): Promise<void> {
  const caja = await objetivo.boundingBox()
  const fondo = await page.locator('main').boundingBox()
  expect(caja).not.toBeNull()
  expect(fondo).not.toBeNull()
  if (caja === null || fondo === null) return
  const centro = caja.x + caja.width / 2
  const centroFondo = fondo.x + fondo.width / 2
  expect(Math.abs(centro - centroFondo)).toBeLessThan(12)
  expect(caja.width).toBeLessThanOrEqual(576 + 2)
}

async function sembrarComprobantesDeEjemplo(): Promise<void> {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  const aplicacion = initializeApp(
    { projectId: 'demo-suitpay' },
    `e2e-sire-${randomUUID()}`,
  )
  try {
    const base = getFirestore(aplicacion)
    const desglose = {
      baseImponibleCentimos: 10_000,
      igvCentimos: 1_800,
      exoneradoCentimos: 0,
      inafectoCentimos: 0,
      icbperCentimos: 0,
      totalCentimos: 11_800,
    }
    await base
      .collection('comprobantes')
      .doc('sire-e2e-f001-15')
      .set({
        estado: 'aceptado',
        tipoDocumento: 'factura',
        serie: 'F001',
        numero: 15,
        cliente: {
          tipoDocumento: 'RUC',
          numeroDocumento: '20100070970',
          denominacion: 'CLIENTE EJEMPLO',
          direccion: null,
          eventual: false, // pragma: allowlist secret
        },
        lineas: [],
        total: 11_800,
        desglose,
        emitidoEn: Timestamp.fromDate(new Date('2026-03-15T15:00:00.000Z')),
        vendedorId: 'admin-de-prueba',
      })
    await base
      .collection('comprobantes')
      .doc('sire-e2e-b001-3')
      .set({
        estado: 'aceptado',
        tipoDocumento: 'boleta',
        serie: 'B001',
        numero: 3,
        cliente: null,
        lineas: [],
        total: 5_000,
        desglose: {
          baseImponibleCentimos: 4_237,
          igvCentimos: 763,
          exoneradoCentimos: 0,
          inafectoCentimos: 0,
          icbperCentimos: 0,
          totalCentimos: 5_000,
        },
        emitidoEn: Timestamp.fromDate(new Date('2026-03-10T15:00:00.000Z')),
        vendedorId: 'admin-de-prueba',
      })
  } finally {
    await deleteApp(aplicacion)
  }
}
