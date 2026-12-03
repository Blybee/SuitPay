import { expect, test } from '@playwright/test'
import {
  entrarComoAdministradorE2E,
  entrarComoJefeE2E,
  entrarComoVendedorE2E,
} from './ayudas-sesion.ts'

const PDF = 'tests/fixtures/ventas-historicas/resumen-ficticio.pdf'

test.setTimeout(60_000)

test('un vendedor no entra a ventas históricas', async ({ page }) => {
  await entrarComoVendedorE2E(page)
  await page.goto('/administracion/ventas-historicas')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByLabel('PDF de ventas históricas')).toHaveCount(0)
})

test('el jefe consulta y no importa', async ({ page }) => {
  await entrarComoJefeE2E(page)
  await page.goto('/administracion/ventas-historicas')
  await expect(
    page.getByRole('heading', { name: 'Ventas históricas' }),
  ).toBeAttached()
  await expect(page.getByLabel('PDF de ventas históricas')).toHaveCount(0)
  await expect(page.getByLabel('Local')).toBeVisible()
})

test('el administrador cuadra el PDF ficticio y lo guarda', async ({
  page,
}) => {
  await entrarComoAdministradorE2E(page)
  await page.goto('/administracion/ventas-historicas')
  await page.getByLabel('PDF de ventas históricas').setInputFiles(PDF)
  await expect(page.getByTestId('cuadre-ventas-historicas')).toContainText(
    'Cuadra con el PDF. 0 diferencias.',
  )
  await page.screenshot({
    path: `/opt/cursor/artifacts/ventas-historicas-cuadre-${test.info().project.name}.png`,
    fullPage: true,
  })
  await page.getByRole('button', { name: 'Guardar histórico' }).click()
  await expect(page.getByRole('button', { name: '2024-01' })).toBeVisible()
  await page.getByRole('button', { name: '2024-01' }).click()
  await expect(page.getByText('DISTRIBUIDORA LOS ANDES S.A.C.')).toBeVisible()
  await page.screenshot({
    path: `/opt/cursor/artifacts/ventas-historicas-mes-${test.info().project.name}.png`,
    fullPage: true,
  })
})
