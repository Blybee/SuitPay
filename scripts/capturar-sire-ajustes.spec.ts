import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { entrarComoAdministradorE2E } from '../tests/e2e/ayudas-sesion.ts'

/**
 * Kit para la revisión de Nova. Página completa, animaciones apagadas,
 * 600 ms de espera y `scrollWidth <= innerWidth` antes de cada captura.
 */

const CARPETA = '/cursor/stores/self/sire-ui-ajustes-r2'
const PROPUESTA_VENTAS = readFileSync(
  'tests/fixtures/sire/rvie-ejemplo.txt',
  'utf8',
)
const PROPUESTA_COMPRAS = propuestaCompras()

const VACIOS = [
  { ancho: 1280, alto: 720 },
  { ancho: 390, alto: 844 },
] as const

const POBLADOS = [
  { ancho: 1280, alto: 720 },
  { ancho: 1366, alto: 768 },
  { ancho: 390, alto: 844 },
] as const

test('captura los ajustes de UI de SIRE', async ({ page }) => {
  test.setTimeout(8 * 60 * 1000)
  mkdirSync(CARPETA, { recursive: true })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await sembrarComprobantes()
  await entrarComoAdministradorE2E(page)

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/administracion/sire')
  await page.getByLabel('Periodo').fill('2020-01')
  await esperarVacio(page)
  await expect(
    page.getByText('SuitPay no declara ni sube el registro.'),
  ).toHaveCount(0)

  await capturarAnchos(page, VACIOS, 'ventas-vacio', anclasDeVentas(page))
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('tab', { name: 'Compras (RCE)' }).click()
  await esperarVacio(page)
  await expect(page.getByTestId('conteo')).toHaveCount(0)
  await capturarAnchos(page, VACIOS, 'compras-vacio', anclasDeCompras(page))

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('tab', { name: 'Diferencias del cruce' }).click()
  await expect(
    page
      .getByRole('region', { name: 'Diferencias del cruce' })
      .getByRole('status'),
  ).toHaveText('Sin diferencias en este periodo.')
  await expect(page.getByTestId('conteo')).toHaveCount(0)
  await capturarAnchos(
    page,
    VACIOS,
    'diferencias-vacio',
    anclasDeDiferencias(page),
  )

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('tab', { name: 'Credenciales SOL' }).click()
  await expect(page.getByTestId('estado-credenciales')).toBeVisible()
  await expect(
    page.getByRole('region', { name: 'Credenciales SOL' }).getByRole('alert'),
  ).toHaveCount(0)
  await capturarAnchos(page, VACIOS, 'credenciales-sin-error')

  await page.route('**/_serverFn/**', async (ruta) => {
    if (decodificar(ruta.request().url()).includes('verCredencialesSireFn')) {
      await ruta.abort('failed')
      return
    }
    await ruta.continue()
  })
  await page.reload()
  await page.getByRole('tab', { name: 'Credenciales SOL' }).click()
  await expect(page.getByRole('alert')).toContainText(
    'No se pudieron leer las credenciales',
  )
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible()
  await capturarAnchos(page, VACIOS, 'credenciales-error')
  await page.unroute('**/_serverFn/**')

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/administracion/sire')
  await page.getByLabel('Periodo').fill('2026-03')
  await subir(page, PROPUESTA_VENTAS)
  await expect(page.getByText(/Se cruzaron/)).toBeVisible({ timeout: 20_000 })
  await expect(
    page.getByText('F001-15').filter({ visible: true }).first(),
  ).toBeVisible()
  await expect(page.getByText(/Se cruzaron/)).toBeHidden({ timeout: 8_000 })
  await capturarAnchos(page, POBLADOS, 'ventas-poblado', anclasDeVentas(page))

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('tab', { name: 'Compras (RCE)' }).click()
  await page.getByLabel('Periodo').fill('2026-03')
  await subir(page, PROPUESTA_COMPRAS)
  await expect(page.getByText(/Se cruzaron/)).toBeVisible({ timeout: 20_000 })
  await expect(
    page
      .getByText('PROVEEDOR EJEMPLO S.A.C.')
      .filter({ visible: true })
      .first(),
  ).toBeVisible()
  await expect(page.getByText(/Se cruzaron/)).toBeHidden({ timeout: 8_000 })
  await capturarAnchos(page, POBLADOS, 'compras-poblado', anclasDeCompras(page))

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('tab', { name: 'Diferencias del cruce' }).click()
  await expect(page.getByTestId('conteo')).toContainText('diferencia')
  await expect(
    page.locator('button:text-is("F001-15"):visible').first(),
  ).toBeVisible()
  await capturarAnchos(
    page,
    POBLADOS,
    'diferencias-poblado',
    anclasDeDiferencias(page),
  )

  writeFileSync(`${CARPETA}/LEEME.md`, leeme())
})

async function esperarVacio(page: Page): Promise<void> {
  const vacio = page.getByText('Sube el archivo de propuesta o pídela a SUNAT.')
  await expect(async () => {
    if (await vacio.isVisible()) return
    const reintentar = page.getByRole('button', { name: 'Reintentar' })
    if (await reintentar.isVisible()) await reintentar.click()
    await expect(vacio).toBeVisible({ timeout: 4_000 })
  }).toPass({ timeout: 25_000 })
}

function anclasDeVentas(page: Page): Locator[] {
  return [
    page.getByLabel('Periodo'),
    page.getByLabel('Buscar'),
    page.getByText('Subir propuesta', { exact: true }),
    page.getByRole('button', { name: 'Exportar ZIP' }),
    page.getByRole('button', { name: 'Pedir a SUNAT' }),
  ]
}

function anclasDeCompras(page: Page): Locator[] {
  return [
    page.getByLabel('Periodo'),
    page.getByLabel('Buscar'),
    page.getByText('Subir propuesta', { exact: true }),
    page.getByRole('button', { name: 'Agregar proveedor' }),
    page.getByRole('button', { name: 'Pedir a SUNAT' }),
  ]
}

function anclasDeDiferencias(page: Page): Locator[] {
  return [
    page.getByLabel('Periodo'),
    page.getByLabel('Libro'),
    page.getByLabel('Tipo de aviso'),
    page.getByLabel('Buscar'),
  ]
}

async function capturarAnchos(
  page: Page,
  anchos: readonly { ancho: number; alto: number }[],
  nombre: string,
  anclas?: readonly Locator[],
): Promise<void> {
  for (const vista of anchos) {
    await page.setViewportSize({ width: vista.ancho, height: vista.alto })
    if (anclas !== undefined && vista.ancho >= 1280) {
      await afirmarMismaFila(anclas)
    }
    await disparar(page, vista.ancho, nombre)
  }
}

async function afirmarMismaFila(controles: readonly Locator[]): Promise<void> {
  const alturas: number[] = []
  for (const control of controles) {
    await expect(control).toBeVisible()
    const caja = await control.boundingBox()
    expect(caja).not.toBeNull()
    alturas.push(caja?.y ?? 0)
  }
  expect(Math.max(...alturas) - Math.min(...alturas)).toBeLessThan(16)
}

async function disparar(
  page: Page,
  ancho: number,
  nombre: string,
): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(600)
  const desborde = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }))
  expect(
    desborde.scroll,
    `${nombre}-${ancho} desborda: scrollWidth ${desborde.scroll} > innerWidth ${desborde.inner}`,
  ).toBeLessThanOrEqual(desborde.inner)
  if (ancho <= 400) {
    const tabs = await page
      .getByRole('tablist', { name: 'Secciones SIRE' })
      .evaluate((nodo) => ({
        scroll: nodo.scrollWidth,
        client: nodo.clientWidth,
      }))
    expect(
      tabs.scroll,
      `${nombre}-${ancho} recorta el tablist: scrollWidth ${tabs.scroll} > clientWidth ${tabs.client}`,
    ).toBeLessThanOrEqual(tabs.client)
  }
  await page.evaluate(() => {
    const main = document.querySelector('main')
    const cadena: HTMLElement[] = []
    if (main instanceof HTMLElement) {
      let nodo: HTMLElement | null = main
      while (nodo !== null) {
        cadena.push(nodo)
        nodo = nodo.parentElement
      }
    }
    const vista = document.documentElement.clientWidth
    for (const item of cadena) {
      const medido = item.clientWidth
      item.dataset['capturaExpandida'] = '1'
      item.style.setProperty('overflow', 'visible', 'important')
      item.style.setProperty('height', 'auto', 'important')
      item.style.setProperty('max-height', 'none', 'important')
      item.style.setProperty('flex', '0 0 auto', 'important')
      item.style.setProperty('width', `${medido}px`, 'important')
      item.style.setProperty('max-width', `${medido}px`, 'important')
    }
    document.documentElement.dataset['capturaExpandida'] = '1'
    document.body.dataset['capturaExpandida'] = '1'
    document.documentElement.style.setProperty(
      'width',
      `${vista}px`,
      'important',
    )
    document.body.style.setProperty('width', `${vista}px`, 'important')
    document.body.style.setProperty('max-width', `${vista}px`, 'important')
  })
  try {
    await page.screenshot({
      path: `${CARPETA}/${nombre}-${ancho}.png`,
      fullPage: true,
      animations: 'disabled',
    })
  } finally {
    await page.evaluate(() => {
      for (const item of document.querySelectorAll(
        '[data-captura-expandida]',
      )) {
        if (item instanceof HTMLElement) {
          item.removeAttribute('style')
          delete item.dataset['capturaExpandida']
        }
      }
    })
  }
}

async function subir(page: Page, contenido: string): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles({
    name: 'propuesta-ejemplo.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(contenido),
  })
}

function decodificar(url: string): string {
  const id = url.split('/_serverFn/')[1]?.split('?')[0] ?? ''
  try {
    return Buffer.from(decodeURIComponent(id), 'base64').toString('utf8')
  } catch {
    return ''
  }
}

function propuestaCompras(): string {
  const campos = Array.from({ length: 26 }, () => '')
  campos[0] = '20535643998'
  campos[2] = '202603'
  campos[4] = '11/03/2026'
  campos[6] = '01'
  campos[7] = 'E001'
  campos[9] = '44'
  campos[11] = '6'
  campos[12] = '20100070970'
  campos[13] = 'PROVEEDOR EJEMPLO S.A.C.'
  for (const indice of [14, 15, 16, 17, 18, 19, 22, 24]) {
    campos[indice] = '0.00'
  }
  campos[14] = '100.00'
  campos[15] = '18.00'
  campos[24] = '118.00'
  campos[25] = 'PEN'
  return `# DATOS DE EJEMPLO. No es una propuesta real de SUNAT.\n${campos.join('|')}\n`
}

async function sembrarComprobantes(): Promise<void> {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  const aplicacion = initializeApp(
    { projectId: 'demo-suitpay' }, // pragma: allowlist secret
    `capturas-ajustes-${randomUUID()}`,
  )
  try {
    const base = getFirestore(aplicacion)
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
        desglose: {
          baseImponibleCentimos: 10_000,
          igvCentimos: 1_800,
          exoneradoCentimos: 0,
          inafectoCentimos: 0,
          icbperCentimos: 0,
          totalCentimos: 11_800,
        },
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

function leeme(): string {
  return `# SIRE · ajustes de UI

Datos de ejemplo. Ninguna captura llama a SUNAT.

Cada archivo es \`<estado>-<ancho>.png\`. Página completa, \`animations: 'disabled'\`, \`prefers-reduced-motion: reduce\` y 600 ms de espera. Antes de cada captura se comprueba \`scrollWidth <= innerWidth\`. A 390, además, \`tablist.scrollWidth <= tablist.clientWidth\`. En 1280 y 1366, Periodo, Buscar y las acciones de la fila comparten la misma coordenada vertical.

| Estado | 1280×720 | 1366×768 | 390 |
| --- | --- | --- | --- |
| Ventas vacío | ventas-vacio-1280.png | — | ventas-vacio-390.png |
| Compras vacío | compras-vacio-1280.png | — | compras-vacio-390.png |
| Diferencias vacío | diferencias-vacio-1280.png | — | diferencias-vacio-390.png |
| Credenciales sin aviso | credenciales-sin-error-1280.png | — | credenciales-sin-error-390.png |
| Credenciales con BandaDeError | credenciales-error-1280.png | — | credenciales-error-390.png |
| Ventas con datos | ventas-poblado-1280.png | ventas-poblado-1366.png | ventas-poblado-390.png |
| Compras con datos | compras-poblado-1280.png | compras-poblado-1366.png | compras-poblado-390.png |
| Diferencias con datos | diferencias-poblado-1280.png | diferencias-poblado-1366.png | diferencias-poblado-390.png |

El aviso de credenciales es el fallo real de lectura («No se pudieron leer las credenciales» + Reintentar), dentro de la columna \`mx-auto w-full max-w-xl\`. El texto «SUNAT no respondió la propuesta…» usa la misma \`BandaDeError\` (\`mx-auto w-full max-w-xl\`); lo cubre el test unitario, sin llamar a SUNAT.
`
}
