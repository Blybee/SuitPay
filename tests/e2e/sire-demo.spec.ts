import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { textoDeZip } from '../../src/server/sire/zip.ts'
import { entrarComoAdministradorE2E } from './ayudas-sesion.ts'

const CLAVE = 'suitpay:sire:demo'
const FUNCION_SIRE = /SireFn|RvieFn|RceFn/

function periodoActualLima(): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date())
  const anio = partes.find((parte) => parte.type === 'year')?.value ?? ''
  const mes = partes.find((parte) => parte.type === 'month')?.value ?? ''
  return `${anio}-${mes}`
}

/** La lista móvil y la tabla de escritorio conviven; una va oculta. */
function textoVisible(page: Page, texto: string) {
  return page.getByText(texto, { exact: true }).filter({ visible: true }).first()
}

function nombreDeFuncion(url: string): string {
  const id = url.split('/_serverFn/')[1]?.split('?')[0] ?? ''
  try {
    return Buffer.from(decodeURIComponent(id), 'base64').toString('utf8')
  } catch {
    return ''
  }
}

test('el modo demo carga noviembre 2026 sin backend y solo se apaga por la URL', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await entrarComoAdministradorE2E(page)
  const llamadas: string[] = []
  page.on('request', (peticion) => {
    if (!peticion.url().includes('/_serverFn/')) return
    const nombre = nombreDeFuncion(peticion.url())
    if (FUNCION_SIRE.test(nombre)) llamadas.push(nombre)
  })

  await page.goto('/administracion/sire?demo=1')
  await expect(page.getByLabel('Periodo')).toHaveValue('2026-11')
  await expect(textoVisible(page, 'FERRETERIA EL CONDOR S.A.C.')).toBeVisible()
  await expect(textoVisible(page, 'FC01-15')).toBeVisible()
  await expect(textoVisible(page, 'F001-1100')).toBeVisible()
  await expect(page.getByTestId('conteo')).toHaveText('6 comprobantes')
  await expect(
    page.getByRole('button', { name: '3 con diferencias' }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'y 1 que falta en SUNAT' }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: /salir del modo demo/i }),
  ).toHaveCount(0)
  await expect(page.getByText(/salir del modo demo/i)).toHaveCount(0)
  expect(
    await page.evaluate((clave) => sessionStorage.getItem(clave), CLAVE),
  ).toBe('1')

  const descargaPromesa = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar ZIP' }).click()
  const descarga = await descargaPromesa
  expect(descarga.suggestedFilename()).toBe(
    'LE205356439982026110014040002OIM2.zip',
  )
  const ruta = await descarga.path()
  expect(ruta.length).toBeGreaterThan(0)
  const texto = textoDeZip(new Uint8Array(readFileSync(ruta)))
  expect(texto).toContain('FERRETERIA EL CONDOR S.A.C.')
  expect(texto).toContain('1800.00')
  expect(texto).not.toContain('2000.00')
  expect(texto).not.toContain('|1100|')

  await page.getByRole('tab', { name: 'Compras (RCE)' }).click()
  await expect(page.getByTestId('conteo')).toHaveText('3 comprobantes')
  await expect(textoVisible(page, 'E001-45210')).toBeVisible()
  await expect(
    textoVisible(page, 'TUBERIAS Y CONEXIONES DEL SUR S.A.C.'),
  ).toBeVisible()
  await expect(
    textoVisible(page, 'CERAMICOS Y GRIFOS LIMA S.A.C.'),
  ).toBeVisible()

  await page.getByRole('tab', { name: 'Diferencias del cruce' }).click()
  await expect(page.getByTestId('conteo')).toHaveText(
    '9 diferencias en 7 comprobantes',
  )
  const registrar = page
    .getByRole('button', { name: 'Registrar' })
    .filter({ visible: true })
  await expect(registrar).toHaveCount(1)
  await registrar.click()
  await page.getByRole('button', { name: 'Guardar proveedor' }).click()
  await expect(
    page.getByRole('button', { name: 'Registrar' }).filter({ visible: true }),
  ).toHaveCount(0)

  await page.getByRole('tab', { name: 'Credenciales SOL' }).click()
  await expect(page.getByTestId('estado-credenciales')).toContainText(
    'Configurada',
  )
  await expect(
    page.getByText(
      'Distribuidora Salomon Pacifico S.A.C. · RUC 20535643998',
    ),
  ).toBeVisible()
  await expect(page.getByLabel('Clave SOL')).toHaveValue('')
  expect(llamadas).toEqual([])

  await page.goto('/administracion/sire')
  await expect(page.getByLabel('Periodo')).toHaveValue('2026-11')
  await expect(textoVisible(page, 'FERRETERIA EL CONDOR S.A.C.')).toBeVisible()
  expect(
    await page.evaluate((clave) => sessionStorage.getItem(clave), CLAVE),
  ).toBe('1')
  expect(llamadas).toEqual([])

  await page.goto('/administracion/sire?demo=0')
  await expect(page.getByLabel('Periodo')).toHaveValue(periodoActualLima())
  expect(
    await page.evaluate((clave) => sessionStorage.getItem(clave), CLAVE),
  ).toBeNull()
  await expect(page.getByText('FERRETERIA EL CONDOR S.A.C.')).toHaveCount(0)
  await expect.poll(() => llamadas.length).toBeGreaterThan(0)
})

test('sin el flag el panel pide el periodo real', async ({ page }) => {
  test.setTimeout(60_000)
  await entrarComoAdministradorE2E(page)
  const llamadas: string[] = []
  page.on('request', (peticion) => {
    if (!peticion.url().includes('/_serverFn/')) return
    const nombre = nombreDeFuncion(peticion.url())
    if (FUNCION_SIRE.test(nombre)) llamadas.push(nombre)
  })

  await page.goto('/administracion/sire')
  await expect(page.getByLabel('Periodo')).toHaveValue(periodoActualLima())
  await expect(page.getByText('FERRETERIA EL CONDOR S.A.C.')).toHaveCount(0)
  expect(
    await page.evaluate((clave) => sessionStorage.getItem(clave), CLAVE),
  ).toBeNull()
  await expect.poll(() => llamadas.length).toBeGreaterThan(0)
  expect(llamadas.some((nombre) => nombre.includes('leerRvieFn'))).toBe(true)
})
