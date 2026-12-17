import { expect, test } from '@playwright/test'
import { entrarComoJefeE2E } from './ayudas-sesion.ts'

test.describe('fichaje por sucursal', () => {
  test.describe.configure({ mode: 'serial' })

  test('Lampa, Paruro y /fichar muestran su tolerancia, y una sucursal inválida es 404', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await page.goto('/fichar/lampa')
    await expect(page.getByRole('heading', { name: 'Fichaje' })).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByText('Sucursal Lampa')).toBeVisible()
    await expect(page.locator('.instrucciones .warn')).toHaveText('10:15')
    await expect(page.locator('.instrucciones')).not.toContainText('10:30')

    await page.goto('/fichar/paruro')
    await expect(page.getByText('Sucursal Paruro')).toBeVisible()
    await expect(page.locator('.instrucciones .warn')).toHaveText('10:30')
    await expect(page.locator('.instrucciones')).not.toContainText('10:15')
    await page.screenshot({
      path: '/opt/cursor/artifacts/fichar-paruro.png',
      fullPage: true,
    })

    await page.goto('/fichar')
    await expect(page.getByText('Sucursal Lampa')).toBeVisible()
    await expect(page.locator('.instrucciones .warn')).toHaveText('10:15')

    await page.goto('/fichar/invalida')
    await expect(page).toHaveURL(/\/fichar\/invalida$/)
    await expect(
      page.getByRole('heading', { name: 'Esta pantalla no existe' }),
    ).toBeVisible()
    await expect(page.getByLabel('Correo')).toHaveCount(0)
    await page.screenshot({
      path: '/opt/cursor/artifacts/fichar-404.png',
      fullPage: true,
    })
  })

  test('el panel filtra por local y deja los enlaces de Lampa y Paruro en una fila', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 700 })
    await entrarComoJefeE2E(page)

    const filtro = page.getByRole('group', { name: 'Local' })
    await expect(filtro).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Abrir fichaje de Lampa' }),
    ).toHaveAttribute('href', '/fichar/lampa')
    await expect(
      page.getByRole('link', { name: 'Abrir fichaje de Paruro' }),
    ).toHaveAttribute('href', '/fichar/paruro')
    await expect(
      page.getByRole('button', { name: 'Copiar enlace de Paruro' }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Compartir Lampa por WhatsApp' }),
    ).toBeVisible()
    await expect(page.getByText(/Lampa hasta las 10:15/)).toBeVisible()
    await expect(page.getByText(/Paruro hasta las 10:30/)).toBeVisible()

    const nav = page.locator('.fichaje .nav')
    const cajaNav = await nav.boundingBox()
    const cajaFiltro = await filtro.boundingBox()
    const cajaParuro = await page
      .getByRole('link', { name: 'Abrir fichaje de Paruro' })
      .boundingBox()
    expect(cajaNav?.height ?? 999).toBeLessThan(64)
    expect(
      Math.abs((cajaFiltro?.y ?? 0) - (cajaParuro?.y ?? 999)),
    ).toBeLessThan(8)

    await filtro.getByRole('button', { name: 'Paruro' }).click()
    await expect(page.getByText(/Hasta las 10:30 es presente/)).toBeVisible()
    await expect(page.getByText(/Lampa hasta las 10:15/)).toHaveCount(0)
    await expect(
      filtro.getByRole('button', { name: 'Paruro' }),
    ).toHaveAttribute('aria-pressed', 'true')

    await page.screenshot({
      path: '/opt/cursor/artifacts/fichaje-panel-paruro.png',
      fullPage: true,
    })

    await page.setViewportSize({ width: 390, height: 800 })
    await expect(filtro.getByRole('button', { name: 'Paruro' })).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Abrir fichaje de Paruro' }),
    ).toBeVisible()
    const cajaEstrecha = await page.locator('.fichaje .nav').boundingBox()
    const cajaVista = await page.locator('.vista-disparador').boundingBox()
    const cajaFiltroEstrecho = await filtro.boundingBox()
    expect(cajaEstrecha?.height ?? 999).toBeLessThan(80)
    expect(
      (cajaFiltroEstrecho?.x ?? 0) >=
        (cajaVista?.x ?? 0) + (cajaVista?.width ?? 0) - 1,
    ).toBe(true)
    await page.screenshot({
      path: '/opt/cursor/artifacts/fichaje-panel-estrecho.png',
    })
  })
})
