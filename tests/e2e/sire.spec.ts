import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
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
  await expect(paginaJefe).toHaveURL(/\/$/)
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
