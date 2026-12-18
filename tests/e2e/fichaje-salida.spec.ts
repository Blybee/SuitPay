import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { expect, test } from '@playwright/test'
import { diaEnLima } from '../../src/domain/anulacion/ventana.ts'
import { entrarComoJefeE2E } from './ayudas-sesion.ts'

test.describe('fichaje: vista y salida', () => {
  test('el menú de vistas a 390 se puede pulsar y en 1280 las pestañas siguen', async ({
    page,
  }, prueba) => {
    test.skip(
      prueba.project.name !== 'escritorio',
      'Este caso fija 390 y 1280 por su cuenta.',
    )
    test.setTimeout(90_000)
    await page.setViewportSize({ width: 390, height: 844 })
    await entrarComoJefeE2E(page)

    await page.locator('.vista-disparador').click()
    const historico = page.getByRole('option', { name: 'Histórico' })
    await expect(historico).toBeVisible()
    const golpeable = await historico.evaluate((nodo) => {
      const caja = nodo.getBoundingClientRect()
      const x = caja.left + caja.width / 2
      const y = caja.top + caja.height / 2
      const encima = document.elementFromPoint(x, y)
      return nodo === encima || nodo.contains(encima)
    })
    expect(golpeable).toBe(true)
    await page.screenshot({
      path: '/opt/cursor/artifacts/fichaje-dropdown-390.png',
    })
    await historico.click()
    await expect(
      page.getByRole('heading', { name: /Histórico del/ }),
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { name: /Solicitudes de/ }),
    ).toHaveCount(0)

    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(page.locator('.vista-disparador')).toBeHidden()
    await page.getByRole('tab', { name: /Registro manual/ }).click()
    await expect(
      page.getByRole('heading', { name: /Fichaje manual/ }),
    ).toBeVisible()
    await page.getByRole('tab', { name: /Aprobaciones/ }).click()
    await expect(
      page.getByRole('heading', { name: /Solicitudes de/ }),
    ).toBeVisible()
    await page.getByRole('tab', { name: /Histórico/ }).click()
    await expect(
      page.getByRole('heading', { name: /Histórico del/ }),
    ).toBeVisible()
  })

  test('el panel muestra entrada y salida, y el teléfono pide salida desde las 20:00', async ({
    page,
  }, prueba) => {
    test.skip(
      prueba.project.name !== 'escritorio',
      'Este caso fija 390 y 1280 por su cuenta.',
    )
    test.setTimeout(90_000)
    const hoy = diaEnLima(new Date())
    const dia = Number(hoy.slice(8, 10))
    await sembrarMarcas(hoy)

    await page.setViewportSize({ width: 390, height: 844 })
    await entrarComoJefeE2E(page)

    const pendiente = page
      .getByRole('listitem')
      .filter({ hasText: 'Nora Salas' })
    await expect(pendiente.getByText('Salida', { exact: true })).toBeVisible()
    await expect(pendiente.getByText('Paruro')).toBeVisible()
    await page.screenshot({
      path: '/opt/cursor/artifacts/fichaje-cola-salida.png',
      fullPage: true,
    })

    await page.locator('.vista-disparador').click()
    await page.getByRole('option', { name: 'Registro manual' }).click()
    await expect(page.getByText('E 10:04 · S 20:12')).toBeVisible()
    await expect(page.getByText('E 09:50 · S —')).toBeVisible()
    await expect(page.getByText('E — · S 20:30')).toBeVisible()
    await page.screenshot({
      path: '/opt/cursor/artifacts/fichaje-equipo-entrada-salida.png',
      fullPage: true,
    })

    await page.locator('.vista-disparador').click()
    await page.getByRole('option', { name: 'Histórico' }).click()
    const celda = page.getByRole('button', { name: `${dia}, presente` })
    await expect(celda.first()).toBeVisible()
    await celda.first().click()
    await expect(page.getByText('E 10:04 · S 20:12')).toBeVisible()

    const descarga = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Exportar CSV' }).click()
    const archivo = await descarga
    const texto = await readFile(await archivo.path(), 'utf8')
    expect(texto.split('\n')[0]).toBe(
      'trabajador,dia,estado,hora_entrada,hora_salida',
    )
    expect(texto).toContain(`Ana Quispe,${hoy},presente,10:04,20:12`)
    expect(texto).toContain('20:30')

    await page.screenshot({
      path: '/opt/cursor/artifacts/fichaje-historico-salida.png',
      fullPage: true,
    })

    await page.clock.install({ time: new Date('2026-06-15T19:59:00-05:00') })
    await page.goto('/fichar')
    await expect(
      page.getByRole('button', { name: 'Enviar entrada' }),
    ).toBeVisible()
    await expect(page).toHaveTitle(/Solicitar entrada/)

    await page.clock.setFixedTime(new Date('2026-06-15T20:00:00-05:00'))
    await page.goto('/fichar')
    await expect(page.getByText('Nueva salida')).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Enviar salida' }),
    ).toBeVisible()
    await expect(page).toHaveTitle(/Solicitar salida/)
    await page.screenshot({
      path: '/opt/cursor/artifacts/fichar-salida-20h.png',
      fullPage: true,
    })
  })
})

async function sembrarMarcas(hoy: string): Promise<void> {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  const aplicacion = initializeApp(
    { projectId: 'demo-suitpay' },
    `fichaje-vista-${randomUUID()}`,
  )
  try {
    const base = getFirestore(aplicacion)
    const lote = base.batch()
    lote.set(base.collection('fichajes').doc(`e2e-ana-${hoy}`), {
      nombre: 'Ana Quispe',
      nombreClave: 'ana quispe',
      sucursal: 'lampa',
      origen: 'manual',
      estadoSolicitud: 'aprobada',
      diaLima: hoy,
      estadoDia: 'presente',
      horaEntrada: Timestamp.fromDate(new Date(`${hoy}T10:04:00-05:00`)),
      horaSalida: Timestamp.fromDate(new Date(`${hoy}T20:12:00-05:00`)),
      folio: 9101,
    })
    lote.set(base.collection('fichajes').doc(`e2e-luis-${hoy}`), {
      nombre: 'Luis Poma',
      nombreClave: 'luis poma',
      sucursal: 'lampa',
      origen: 'manual',
      estadoSolicitud: 'aprobada',
      diaLima: hoy,
      estadoDia: 'presente',
      horaEntrada: Timestamp.fromDate(new Date(`${hoy}T09:50:00-05:00`)),
      folio: 9102,
    })
    lote.set(base.collection('fichajes').doc(`e2e-mia-${hoy}`), {
      nombre: 'Mia Rios',
      nombreClave: 'mia rios',
      sucursal: 'lampa',
      origen: 'solicitud',
      estadoSolicitud: 'aprobada',
      tipo: 'salida',
      diaLima: hoy,
      horaEntrada: null,
      horaSalida: Timestamp.fromDate(new Date(`${hoy}T20:30:00-05:00`)),
      folio: 9103,
    })
    lote.set(base.collection('fichajes').doc(`e2e-nora-${hoy}`), {
      nombre: 'Nora Salas',
      nombreClave: 'nora salas',
      sucursal: 'paruro',
      tipo: 'salida',
      origen: 'solicitud',
      estadoSolicitud: 'pendiente',
      solicitadaEn: Timestamp.fromDate(new Date(`${hoy}T20:05:00-05:00`)),
      horaEntrada: null,
      diaLima: null,
    })
    await lote.commit()
  } finally {
    await deleteApp(aplicacion)
  }
}
