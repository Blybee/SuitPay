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
  {
    codigo: 'ABR-01',
    descripcion: 'ABRAZADERA METALICA 01',
    unidad: 'UND',
    precio: 100,
    activo: true,
  },
  {
    codigo: 'BRI-02',
    descripcion: 'BRIDA PLASTICA 02',
    unidad: 'UND',
    precio: 100,
    activo: true,
  },
  {
    codigo: 'TUE-03',
    descripcion: 'TUERCA HEXAGONAL 03',
    unidad: 'UND',
    precio: 100,
    activo: true,
  },
  {
    codigo: 'ARA-04',
    descripcion: 'ARANDELA PLANA 04',
    unidad: 'UND',
    precio: 100,
    activo: true,
  },
  {
    codigo: 'PER-05',
    descripcion: 'PERNO CORTO 05',
    unidad: 'UND',
    precio: 100,
    activo: true,
  },
  {
    codigo: 'NIP-06',
    descripcion: 'NIPLE ROSCADO 06',
    unidad: 'UND',
    precio: 100,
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

async function abrirDivision(
  pagina: Page,
  via: 'menu' | 'atajo',
): Promise<void> {
  const panel = pagina.getByRole('group', {
    name: 'Reparto de TUBO PVC 1/2 PULGADA X 3M',
  })
  if (via === 'menu') {
    await pagina.getByTestId('herramientas-pedido').click()
    await pagina.getByRole('menuitem', { name: /Dividir pedido/ }).click()
  } else {
    const cantidad = pagina.getByLabel('Cantidad de TUBO PVC 1/2 PULGADA X 3M')
    await cantidad.focus()
    await pagina.keyboard.press('Shift+Alt+KeyD')
    await expect(panel).toHaveCount(0)
    await pagina.getByLabel('Total del pedido').click()
    await pagina.keyboard.press('Alt+KeyD')
    await expect(panel).toHaveCount(0)
    await pagina.keyboard.press('Shift+Alt+KeyD')
  }
  await expect(panel).toBeVisible()
}

async function dividirTuboYCodo(
  pagina: Page,
  via: 'menu' | 'atajo',
): Promise<void> {
  await abrirDivision(pagina, via)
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
  await dividirTuboYCodo(page, 'menu')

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
  await dividirTuboYCodo(page, 'atajo')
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

function cajasSeSolapan(
  a: { x: number; y: number; width: number; height: number } | null,
  b: { x: number; y: number; width: number; height: number } | null,
): boolean {
  if (a === null || b === null) return true
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  )
}

async function lineasVisibles(pagina: Page): Promise<number> {
  return pagina.evaluate(() => {
    const cantidades = [...document.querySelectorAll('input')].filter((nodo) =>
      (nodo.getAttribute('aria-label') ?? '').startsWith('Cantidad de '),
    )
    const scroll = cantidades[0]?.closest('.overflow-y-auto')
    if (scroll === undefined || scroll === null) return 0
    const caja = scroll.getBoundingClientRect()
    return cantidades.filter((nodo) => {
      const rect = nodo.getBoundingClientRect()
      const altoVisible =
        Math.min(rect.bottom, caja.bottom) - Math.max(rect.top, caja.top)
      return altoVisible >= rect.height * 0.6
    }).length
  })
}

async function llenarParaMedir(pagina: Page): Promise<void> {
  await entrarComoVendedorE2E(pagina)
  for (const termino of [
    'pvc tubo',
    '90 codo',
    '250 pegamento',
    'abrazadera 01',
    'brida 02',
    'tuerca 03',
    'arandela 04',
    'perno 05',
  ]) {
    await agregarBuscando(pagina, termino)
  }
}

function herramientasEn(ancho: number, alto: number) {
  test.use({ viewport: { width: ancho, height: alto } })

  test(`a ${ancho}×${alto} el pedido gana filas y el menú no tapa Emitir`, async ({
    page,
  }) => {
    await llenarParaMedir(page)
    const scroll = page.locator('.overflow-y-auto')
    await expect(scroll.getByTestId('dividir-pedido')).toHaveCount(0)
    await expect(scroll.getByText('Parte líneas enteras')).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'Fotografiar el pedido' }),
    ).toBeVisible()

    const pie = await page.getByTestId('pie-total').boundingBox()
    expect(pie).not.toBeNull()
    expect(pie!.height).toBeLessThanOrEqual(88)
    expect(await lineasVisibles(page)).toBeGreaterThanOrEqual(6)
    await page.screenshot({
      path: `/opt/cursor/artifacts/herramientas-${ancho}-cerrado.png`,
      fullPage: true,
    })

    await page.getByTestId('herramientas-pedido').click()
    const dividir = page.getByRole('menuitem', { name: /Dividir pedido/ })
    const ayudaId = await dividir.getAttribute('aria-describedby')
    expect(ayudaId).toBeTruthy()
    await expect(page.locator(`[id="${ayudaId}"]`)).toHaveText(
      /Parte líneas enteras o una cantidad hacia el otro workspace/,
    )
    const menu = page.getByRole('menu', { name: 'Herramientas del pedido' })
    await expect(menu).toBeVisible()
    const cajaMenu = await menu.boundingBox()
    const emitir = await page
      .getByRole('button', { name: 'Emitir', exact: true })
      .boundingBox()
    const pago = await page
      .getByRole('combobox', { name: 'Pago' })
      .boundingBox()
    const total = await page.getByLabel('Total del pedido').boundingBox()
    expect(cajasSeSolapan(cajaMenu, emitir)).toBe(false)
    expect(cajasSeSolapan(cajaMenu, pago)).toBe(false)
    expect(cajasSeSolapan(cajaMenu, total)).toBe(false)
    expect(cajaMenu!.width).toBeGreaterThan(280)
    expect(cajaMenu!.width).toBeLessThan(380)
    expect(cajaMenu!.height).toBeGreaterThan(80)
    expect(cajaMenu!.height).toBeLessThan(140)
    const pieAbierto = await page.getByTestId('pie-total').boundingBox()
    expect(pieAbierto!.height).toBe(pie!.height)
    await page.screenshot({
      path: `/opt/cursor/artifacts/herramientas-${ancho}-menu.png`,
      fullPage: true,
    })

    await page.keyboard.press('Escape')
    await expect(page.getByTestId('herramientas-pedido')).toBeFocused()

    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.getByTestId('herramientas-pedido').click()
    await page.getByRole('menuitem', { name: /^Captura/ }).click()
    await expect(
      page.getByText(
        /Captura de Pedido copiada|No se pudo copiar la captura|No se pudo generar la captura/,
      ),
    ).toBeVisible()

    await page.getByLabel('Total del pedido').click()
    await page.keyboard.press('Shift+Alt+KeyD')
    await page
      .getByRole('group', { name: 'Reparto de PERNO CORTO 05' })
      .getByText('Se va', { exact: true })
      .click()
    await page.getByTestId('confirmar-division').click()
    await expect(page.getByText('Pedido dividido')).toBeVisible()
    await page.screenshot({
      path: `/opt/cursor/artifacts/herramientas-${ancho}-toast.png`,
      fullPage: true,
    })
  })
}

test.describe('herramientas a 1280×720', () => {
  herramientasEn(1280, 720)
})

test.describe('herramientas a 1366×768', () => {
  herramientasEn(1366, 768)
})

function paginaTotal(page: Page) {
  return page.getByLabel('Total del pedido')
}

function tipoDeDocumento(page: Page) {
  return page.getByRole('combobox', { name: 'Tipo de documento' })
}
