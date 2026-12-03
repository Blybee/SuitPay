import { randomUUID } from 'node:crypto'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { entrarComoVendedorE2E } from './ayudas-sesion.ts'

/**
 * Dividir el pedido entre los dos workspaces del mismo mostrador.
 *
 * Una línea entera se va, otra se parte por cantidad, y la que queda
 * conserva el tipo de documento. Guardar la cotización y emitir la nota
 * no se llevan el otro workspace.
 */

const CATALOGO = [
  {
    codigo: 'TUB-PVC-12',
    descripcion: 'TUBO PVC 1/2 PULGADA X 3M',
    unidad: 'UND',
    precio: 1_250,
    activo: true,
  },
  {
    codigo: 'COD-90-12',
    descripcion: 'CODO PVC 90 GRADOS 1/2',
    unidad: 'UND',
    precio: 180,
    activo: true,
  },
  {
    codigo: 'PEG-250',
    descripcion: 'PEGAMENTO PVC 250 ML',
    unidad: 'UND',
    precio: 850,
    activo: true,
  },
]

async function sembrarCatalogo(pagina: Page): Promise<void> {
  await pagina.addInitScript((productos) => {
    const peticion = indexedDB.open('suitpay', 1)
    peticion.onupgradeneeded = () => {
      const bd = peticion.result
      if (!bd.objectStoreNames.contains('pedido'))
        bd.createObjectStore('pedido')
      if (!bd.objectStoreNames.contains('catalogo')) {
        bd.createObjectStore('catalogo')
      }
    }
    peticion.onsuccess = () => {
      const bd = peticion.result
      const tx = bd.transaction('catalogo', 'readwrite')
      const almacen = tx.objectStore('catalogo')
      almacen.put({ version: 1, productos, guardadoEn: Date.now() }, 'catalogo')
      almacen.put(
        { version: 1, clientes: [], guardadoEn: Date.now() },
        'indice-de-clientes',
      )
      almacen.put(
        {
          umbralIdentificacionBoleta: 70_000,
          ventanaAnulacion: 'mismo_dia',
          formatoImpresionPorDefecto: 'a4',
          guardadoEn: Date.now(),
        },
        'parametros',
      )
    }
  }, CATALOGO)
}

async function sembrarCatalogoPublicado(): Promise<void> {
  process.env['FIRESTORE_EMULATOR_HOST'] ??= '127.0.0.1:8080'
  const aplicacion = initializeApp(
    { projectId: 'demo-suitpay' },
    `catalogo-${randomUUID()}`,
  )
  try {
    const base = getFirestore(aplicacion)
    await base.doc('catalogo/actual').set({
      version: 1,
      productos: CATALOGO,
      categorias: [],
    })
    await base.doc('indices/clientes').set({
      version: 1,
      clientes: [],
    })
  } finally {
    await deleteApp(aplicacion)
  }
}

async function sembrarSerieDeNota(): Promise<void> {
  process.env['FIRESTORE_EMULATOR_HOST'] ??= '127.0.0.1:8080'
  const aplicacion = initializeApp(
    { projectId: 'demo-suitpay' },
    `serie-nota-${randomUUID()}`,
  )
  try {
    const referencia = getFirestore(aplicacion)
      .collection('series')
      .doc('compartida__nota_venta')
    const actual = await referencia.get()
    if (actual.exists) return
    await referencia.set({
      serie: '',
      tipoDocumento: 'nota_venta',
      vendedorId: 'compartida',
      numeroInicial: 1,
      ultimoNumero: 0,
      ultimoNumeroConfirmado: 0,
      activa: true,
      serieIdEnProveedor: null,
      establecimientoId: null,
    })
  } finally {
    await deleteApp(aplicacion)
  }
}

async function agregarBuscando(pagina: Page, termino: string): Promise<void> {
  const entrada = pagina.getByRole('combobox', { name: /Buscar producto/i })
  await entrada.fill(termino)
  const primera = pagina.getByRole('option').first()
  await expect(primera).toBeVisible()
  await primera.click()
}

async function armarTresLineas(pagina: Page): Promise<void> {
  await entrarComoVendedorE2E(pagina)
  await agregarBuscando(pagina, 'pvc tubo')
  await agregarBuscando(pagina, '90 codo')
  await agregarBuscando(pagina, '250 pegamento')
  const cantidadTubo = pagina.getByLabel(
    'Cantidad de TUBO PVC 1/2 PULGADA X 3M',
  )
  await cantidadTubo.fill('10')
  await cantidadTubo.press('Enter')
  await expect(pagina.getByLabel('Total del pedido')).toHaveText('135.30')
}

async function elegirTipo(pagina: Page, nombre: RegExp): Promise<void> {
  await pagina.getByRole('combobox', { name: 'Tipo de documento' }).click()
  await pagina.getByRole('option', { name: nombre }).click()
}

async function dividirTuboYCodo(pagina: Page): Promise<void> {
  await pagina.getByTestId('dividir-pedido').click()
  const tubo = pagina.getByRole('group', {
    name: 'Reparto de TUBO PVC 1/2 PULGADA X 3M',
  })
  await tubo.getByText('Partir', { exact: true }).click()
  await pagina
    .getByLabel('Cantidad que se queda de TUBO PVC 1/2 PULGADA X 3M')
    .fill('3')
  const codo = pagina.getByRole('group', {
    name: 'Reparto de CODO PVC 90 GRADOS 1/2',
  })
  await codo.getByText('Se va', { exact: true }).click()
  await expect(pagina.getByLabel('Total que se queda')).toHaveText('46.00')
  await expect(pagina.getByLabel('Total que se va')).toHaveText('89.30')
  await pagina.getByTestId('confirmar-division').click()
  await expect(pagina.getByText('Pedido dividido')).toBeVisible()
}

async function seguirSiElExitoSigueAbierto(pagina: Page): Promise<void> {
  const siguiente = pagina.getByRole('button', { name: 'Siguiente venta' })
  if (await siguiente.isVisible().catch(() => false)) {
    await siguiente.click()
  }
}

async function irAlOtroWorkspace(pagina: Page): Promise<void> {
  await pagina.getByRole('button', { name: /cambiar de workspace/ }).click()
}

test.beforeEach(async ({ page }) => {
  await sembrarCatalogoPublicado()
  await sembrarCatalogo(page)
})

test('divide una línea entera y una parcial y sobrevive al guardar', async ({
  page,
}) => {
  await armarTresLineas(page)
  await elegirTipo(page, /Boleta/)
  await dividirTuboYCodo(page)

  await expect(paginaTotal(page)).toHaveText('46.00')
  await expect(tipoDeDocumento(page)).toContainText('Boleta')
  await expect(page.getByLabel('Cantidad de PEGAMENTO PVC 250 ML')).toHaveValue(
    '1',
  )
  await expect(
    page.getByLabel('Cantidad de TUBO PVC 1/2 PULGADA X 3M'),
  ).toHaveValue('3')
  await expect(
    page.getByLabel('Cantidad de CODO PVC 90 GRADOS 1/2'),
  ).toHaveCount(0)
  await page.screenshot({
    path: 'test-results/dividir-slot-activo.png',
    fullPage: true,
  })

  await irAlOtroWorkspace(page)
  await expect(page.getByText('Este workspace se queda')).toHaveCount(0)
  await expect(paginaTotal(page)).toHaveText('89.30')
  await expect(tipoDeDocumento(page)).toContainText('Nota de venta')
  await expect(
    page.getByLabel('Cantidad de TUBO PVC 1/2 PULGADA X 3M'),
  ).toHaveValue('7')
  await expect(
    page.getByLabel('Cantidad de CODO PVC 90 GRADOS 1/2'),
  ).toHaveValue('1')
  await page.screenshot({
    path: 'test-results/dividir-otro-workspace.png',
    fullPage: true,
  })

  await page.reload()
  await expect(paginaTotal(page)).toHaveText('89.30')
  await irAlOtroWorkspace(page)
  await expect(paginaTotal(page)).toHaveText('46.00')
  await expect(tipoDeDocumento(page)).toContainText('Boleta')

  await elegirTipo(page, /^Cotización$/)
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(paginaTotal(page)).toHaveText('0.00', { timeout: 15_000 })
  await seguirSiElExitoSigueAbierto(page)

  await page.reload()
  await expect(paginaTotal(page)).toHaveText('0.00', { timeout: 15_000 })
  await irAlOtroWorkspace(page)
  await expect(paginaTotal(page)).toHaveText('89.30')
  await expect(tipoDeDocumento(page)).toContainText('Nota de venta')
  await expect(
    page.getByLabel('Cantidad de CODO PVC 90 GRADOS 1/2'),
  ).toHaveValue('1')
  await page.screenshot({
    path: 'test-results/dividir-tras-guardar.png',
    fullPage: true,
  })
})

test('emitir la parte que se queda no se lleva el otro workspace', async ({
  page,
}) => {
  await sembrarSerieDeNota()
  await armarTresLineas(page)
  await elegirTipo(page, /Boleta/)
  await dividirTuboYCodo(page)
  await expect(tipoDeDocumento(page)).toContainText('Boleta')

  await elegirTipo(page, /Nota de venta/)
  await page.getByRole('button', { name: 'Emitir', exact: true }).click()
  await expect(paginaTotal(page)).toHaveText('0.00', { timeout: 15_000 })
  await seguirSiElExitoSigueAbierto(page)

  await irAlOtroWorkspace(page)
  await expect(paginaTotal(page)).toHaveText('89.30')
  await expect(
    page.getByLabel('Cantidad de CODO PVC 90 GRADOS 1/2'),
  ).toHaveValue('1')
  await expect(tipoDeDocumento(page)).toContainText('Nota de venta')
})

function paginaTotal(page: Page) {
  return page.getByLabel('Total del pedido')
}

function tipoDeDocumento(page: Page) {
  return page.getByRole('combobox', { name: 'Tipo de documento' })
}
