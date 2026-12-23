import { expect, test } from '@playwright/test'

test('sin sesión, /scanner y /scanner/monitor terminan en acceso', async ({
  page,
}) => {
  await page.goto('/scanner')
  await expect(page).toHaveURL(/\/acceso$/, { timeout: 8_000 })
  await page.goto('/scanner/monitor')
  await expect(page).toHaveURL(/\/acceso$/, { timeout: 8_000 })
})

test('un cajero que abre / termina en el escáner', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'suitpay:e2e-sesion',
      JSON.stringify({
        uid: 'cajero-e2e',
        nombre: 'Cajero',
        correo: 'cajero@ejemplo.pe',
        rol: 'cajero',
        activo: true, // pragma: allowlist secret
      }),
    )
  })
  await page.goto('/')
  await expect(page).toHaveURL(/\/scanner$/, { timeout: 8_000 })
  await expect(page.getByRole('tab', { name: 'Escáner' })).toBeVisible()
  const monitor = page.getByRole('link', { name: 'Monitor' })
  if (!(await monitor.isVisible())) {
    await page.getByRole('button', { name: 'Abrir menú' }).click()
  }
  await expect(monitor).toBeVisible()
  await page.goto('/scanner/monitor')
  await expect(
    page.getByRole('heading', { name: 'Monitor de cobros' }),
  ).toBeVisible()
  await page.screenshot({
    path: '/opt/cursor/artifacts/escaner-monitor.png',
    fullPage: true, // pragma: allowlist secret
  })
})

test('el webhook Yape montado rechaza un POST sin Bearer', async ({
  request,
}) => {
  const respuesta = await request.post('/api/yape/ingest', {
    data: { type: 'heartbeat', deviceId: 'caja-yape-1' },
  })
  expect(respuesta.status()).toBe(401)
  expect(await respuesta.json()).toEqual({ ok: false, error: 'unauthorized' }) // pragma: allowlist secret
})

test('un vendedor no entra al escáner', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'suitpay:e2e-sesion',
      JSON.stringify({
        uid: 'vendedor-e2e',
        nombre: 'Vendedor',
        correo: 'vendedor@ejemplo.pe',
        rol: 'vendedor',
        activo: true, // pragma: allowlist secret
      }),
    )
  })
  await page.goto('/scanner')
  await expect(page).not.toHaveURL(/\/scanner/, { timeout: 8_000 })
  await expect(page.getByRole('tab', { name: 'Escáner' })).toHaveCount(0)
})
