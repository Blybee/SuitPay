import { mkdirSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
import type { Page, Route } from '@playwright/test'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import {
  entrarComoAdministradorE2E,
  entrarComoJefeE2E,
} from '../tests/e2e/ayudas-sesion.ts'

/**
 * Kit de capturas de la ronda 3. No corre en CI: vive fuera de tests/e2e.
 * CAPTURAR_SIRE_UI=1 npx playwright test --config playwright.capturas.config.ts --project=escritorio --workers=1
 *
 * Los TXT llevan la marca «DATOS DE EJEMPLO». No son propuestas reales.
 * «Pedir a SUNAT» se aborta en el navegador: no sale ninguna petición.
 */

const CARPETA = '/cursor/stores/self/sire-ui-review-r3'
const ANCHOS = [
  { ancho: 1280, alto: 720 },
  { ancho: 1366, alto: 768 },
  { ancho: 1440, alto: 900 },
  { ancho: 768, alto: 1024 },
  { ancho: 390, alto: 844 },
] as const

const PERIODO = '2026-03'
const MARCA = '# DATOS DE EJEMPLO. No es una propuesta real de SUNAT.'

test.beforeEach(() => {
  test.skip(
    process.env['CAPTURAR_SIRE_UI'] !== '1',
    'kit de capturas, no corre en CI',
  )
})
test.describe.configure({ mode: 'serial' })

test('captura el panel SIRE en los anchos de tienda', async ({
  page,
  browser,
}) => {
  test.setTimeout(12 * 60 * 1000)
  mkdirSync(CARPETA, { recursive: true })
  const alturas: Record<string, number> = {}
  writeFileSync(`${CARPETA}/LEEME.md`, leeme(alturas))
  const freno = instalarFreno(page)
  await sembrarTicketPendiente()

  await entrarComoAdministradorE2E(page)

  for (const vista of ANCHOS) {
    await page.setViewportSize({ width: vista.ancho, height: vista.alto })
    await page.goto('/administracion')
    await expect(page.getByRole('link', { name: 'SIRE' })).toBeVisible()
    await disparar(page, vista.ancho, 'menu-admin')

    await page.goto('/administracion/sire')
    await page.getByLabel('Periodo').fill(PERIODO)
    const vacio = page.getByText(
      'Sube el archivo de propuesta o pídela a SUNAT.',
    )
    const alerta = page.getByRole('alert')
    await expect(vacio.or(alerta)).toBeVisible()
    if (await alerta.isVisible()) {
      await page.getByRole('button', { name: 'Reintentar' }).click()
    }
    await expect(vacio).toBeVisible()
    await disparar(page, vista.ancho, 'ventas-vacio')

    await page.getByLabel('Periodo').fill('2026-02')
    await expect(page.getByText(/Ticket 202602000000001-EJEMPLO/)).toBeVisible()
    await disparar(page, vista.ancho, 'ventas-ticket')
    await page.getByLabel('Periodo').fill(PERIODO)
    await expect(
      page.getByText('Sube el archivo de propuesta o pídela a SUNAT.'),
    ).toBeVisible()

    await page.getByRole('tab', { name: 'Compras (RCE)' }).click()
    await expect(
      page.getByText('Sube el archivo de propuesta o pídela a SUNAT.'),
    ).toBeVisible()
    await disparar(page, vista.ancho, 'compras-vacio')

    const quitarLectura = freno.bloquear('verCredencialesSireFn')
    await page.goto('/administracion/sire')
    await page.getByRole('tab', { name: 'Credenciales SOL' }).click()
    await expect(page.getByRole('alert')).toContainText(
      'No se pudieron leer las credenciales',
    )
    await disparar(page, vista.ancho, 'credenciales-error-lectura')
    quitarLectura()
    await page.reload()
    await page.getByRole('tab', { name: 'Credenciales SOL' }).click()
    await expect(page.getByTestId('estado-credenciales')).toContainText(
      'Sin credenciales',
    )
    await disparar(page, vista.ancho, 'credenciales-sin-configurar')

    await page.getByLabel('Usuario SOL').fill('USUARIO')
    await page.getByLabel('Clave SOL').fill('clave-ejemplo')
    await page.getByLabel('Client id').fill('corto')
    await page.getByLabel('Client secret').fill('corto')
    await page.getByRole('button', { name: 'Guardar' }).click()
    await expect(
      page.getByText('El client ID tiene que tener al menos 8 caracteres.'),
    ).toBeVisible()
    await expect(
      page.getByText('El client secret tiene que tener al menos 8 caracteres.'),
    ).toBeVisible()
    await disparar(page, vista.ancho, 'credenciales-validacion')
    await disparar(page, vista.ancho, 'credenciales-toast-error')
  }

  for (const vista of ANCHOS) {
    await page.setViewportSize({ width: vista.ancho, height: vista.alto })
    await page.goto('/administracion/sire')
    await page.getByRole('tab', { name: 'Credenciales SOL' }).click()
    await page.getByLabel('Usuario SOL').fill('USUARIOEJEMPLO')
    await page.getByLabel('Clave SOL').fill('CLAVE-EJEMPLO-NO-REAL')
    await page.getByLabel('Client id').fill('client-id-ejemplo-01')
    await page.getByLabel('Client secret').fill('secret-ejemplo-01')
    const soltar = freno('guardarCredencialesSireFn')
    await page.getByRole('button', { name: /^(Guardar|Reemplazar)$/ }).click()
    const dialogo = page.getByRole('heading', {
      name: 'Reemplazar credenciales',
    })
    const guardando = page.getByRole('button', { name: 'Guardando…' })
    await expect(dialogo.or(guardando)).toBeVisible()
    if (await dialogo.isVisible()) {
      await page.getByRole('button', { name: 'Reemplazar' }).last().click()
    }
    await expect(guardando).toBeVisible()
    await disparar(page, vista.ancho, 'credenciales-guardando')
    soltar()
    await expect(
      page.getByText('Credenciales guardadas.', { exact: true }), // pragma: allowlist secret
    ).toBeVisible({
      timeout: 20_000,
    })
    await disparar(page, vista.ancho, 'credenciales-toast-exito')
    await expect(page.getByTestId('estado-credenciales')).toContainText(
      'Configurada',
    )
    await disparar(page, vista.ancho, 'credenciales-configurada')

    await page.getByLabel('Usuario SOL').fill('USUARIOEJEMPLO')
    await page.getByLabel('Clave SOL').fill('CLAVE-EJEMPLO-NO-REAL')
    await page.getByLabel('Client id').fill('client-id-ejemplo-02')
    await page.getByLabel('Client secret').fill('secret-ejemplo-02')
    await page.getByRole('button', { name: 'Reemplazar' }).click()
    await expect(
      page.getByRole('heading', { name: 'Reemplazar credenciales' }),
    ).toBeVisible()
    await page.waitForTimeout(600)
    await disparar(page, vista.ancho, 'credenciales-confirmar')
    await page.locator('dialog[open]').screenshot({
      path: `${CARPETA}/credenciales-confirmar-dialogo-${vista.ancho}.png`,
    })
    await page.getByRole('button', { name: 'Cancelar' }).click()
  }

  await sembrarMesDeEjemplo()
  const ventas = propuestaVentas(false) // pragma: allowlist secret
  const ventasConDiferencias = propuestaVentas(true)
  const compras = propuestaCompras(false) // pragma: allowlist secret
  const comprasRechazadas = propuestaCompras(true)

  for (const vista of ANCHOS) {
    await page.setViewportSize({ width: vista.ancho, height: vista.alto })
    await page.goto('/administracion/sire')
    await page.getByLabel('Periodo').fill(PERIODO)
    await subir(page, ventas)
    await expect(page.getByText(/Se cruzaron/).first()).toBeVisible({
      timeout: 20_000,
    })
    await disparar(page, vista.ancho, 'ventas-toast-exito')
    await expect(
      page.getByText('28 comprobantes', { exact: true }),
    ).toBeVisible()
    alturas[`ventas-${vista.ancho}`] = await altoCabecera(page)
    await disparar(page, vista.ancho, 'ventas-con-datos')

    const retener = freno('pedirRvieFn')
    await page.getByRole('button', { name: 'Pedir a SUNAT' }).click()
    await expect(page.getByText('Consultando SUNAT…')).toBeVisible()
    await disparar(page, vista.ancho, 'ventas-cargando')
    retener.cortar()
    await expect(page.getByRole('alert')).toContainText(
      'No se pudo pedir la propuesta a SUNAT',
    )
    await disparar(page, vista.ancho, 'ventas-error-sunat')
    await disparar(page, vista.ancho, 'ventas-toast-error')

    await subir(page, ventasConDiferencias)
    await expect(
      page.getByRole('button', { name: /con diferencias/ }),
    ).toBeVisible({ timeout: 20_000 })
    await disparar(page, vista.ancho, 'ventas-diferencias')
    await page.getByRole('button', { name: /con diferencias/ }).click()
    await expect(page.getByText('F001-2', { exact: true })).toHaveCount(0) // pragma: allowlist secret
    await expect(page.locator(':text-is("F001-900"):visible')).toHaveCount(1)
    await expect(
      page.locator(':text-is("Falta en SuitPay"):visible').first(),
    ).toBeVisible()
    await disparar(page, vista.ancho, 'ventas-filtro')

    await page.getByRole('tab', { name: 'Diferencias del cruce' }).click()
    await page.getByLabel('Tipo de aviso').selectOption('todos')
    await page.getByLabel('Buscar').fill('')
    await expect(page.locator(':text-is("IGV"):visible').first()).toBeVisible()
    await expect(
      page
        .getByText('está en SUNAT y no en SuitPay.')
        .filter({ visible: true }) // pragma: allowlist secret
        .first(),
    ).toBeVisible()
    await disparar(page, vista.ancho, 'avisos-con-datos')
    await page.getByLabel('Tipo de aviso').selectOption('monto')
    await expect(page.locator(':text-is("IGV"):visible').first()).toBeVisible()
    await expect(page.getByText('está en SUNAT y no en SuitPay.')).toHaveCount(
      0,
    )
    await disparar(page, vista.ancho, 'avisos-filtros')
    await page.getByLabel('Buscar').fill('ZZZ-NO-COINCIDE')
    await expect(
      page.getByText('Ninguna diferencia coincide con el filtro.'),
    ).toBeVisible()
    await disparar(page, vista.ancho, 'avisos-sin-resultados')

    await page.getByRole('tab', { name: 'Compras (RCE)' }).click()
    await page.getByLabel('Buscar').fill('')
    const soltarImport = freno('importarRceFn')
    await subir(page, compras)
    await expect(page.getByText('Importando la propuesta…')).toBeVisible()
    await disparar(page, vista.ancho, 'compras-importando')
    soltarImport()
    await expect(page.getByText(/Se cruzaron/).first()).toBeVisible({
      timeout: 20_000,
    })
    await disparar(page, vista.ancho, 'compras-toast-exito')
    await expect(
      page.locator('p', { hasText: /^6 comprobantes/ }),
    ).toBeVisible()
    alturas[`compras-${vista.ancho}`] = await altoCabecera(page)
    await disparar(page, vista.ancho, 'compras-con-datos')

    await subir(page, comprasRechazadas)
    await expect(page.getByText(/líneas rechazadas/).first()).toBeVisible({
      timeout: 20_000,
    })
    await disparar(page, vista.ancho, 'compras-rechazadas')
    const retenerCompras = freno('pedirRceFn')
    await page.getByRole('button', { name: 'Pedir a SUNAT' }).click()
    await expect(page.getByText('Consultando SUNAT…')).toBeVisible()
    retenerCompras.cortar()
    await expect(page.getByRole('alert')).toContainText(
      'No se pudo pedir la propuesta a SUNAT',
    )
    await disparar(page, vista.ancho, 'compras-toast-error')
  }

  await sembrarMesLargo()
  for (const vista of ANCHOS) {
    await page.setViewportSize({ width: vista.ancho, height: vista.alto })
    await page.goto('/administracion/sire')
    await page.getByLabel('Periodo').fill('2026-04')
    await subir(page, propuestaLarga())
    await expect(page.getByText('Mostrando 80 de 90')).toBeVisible({
      timeout: 20_000,
    })
    await disparar(page, vista.ancho, 'ventas-muchos')
  }

  const jefe = await browser.newContext()
  const paginaJefe = await jefe.newPage()
  await entrarComoJefeE2E(paginaJefe)
  for (const vista of ANCHOS) {
    await paginaJefe.setViewportSize({ width: vista.ancho, height: vista.alto })
    await paginaJefe.goto('/administracion')
    await expect(
      paginaJefe.getByRole('link', { name: 'Catálogo' }),
    ).toBeVisible()
    await expect(paginaJefe.getByRole('link', { name: 'SIRE' })).toHaveCount(0)
    await expect(paginaJefe.getByText('Credenciales SOL')).toHaveCount(0)
    await disparar(paginaJefe, vista.ancho, 'menu-no-admin')
  }
  await jefe.close()
  writeFileSync(`${CARPETA}/LEEME.md`, leeme(alturas))
})

async function altoCabecera(page: Page): Promise<number> {
  return page.evaluate(() => {
    const main = document.querySelector('main')
    if (!(main instanceof HTMLElement)) return 0
    const origen = main.getBoundingClientRect().top
    const visible = (el: Element) => el.getClientRects().length > 0
    const listas = [
      ...main.querySelectorAll('[aria-label="Comprobantes de la propuesta"]'),
    ]
    const lista = listas.find(visible)
    if (!(lista instanceof HTMLElement)) return 0
    const celda = [...lista.querySelectorAll('[role="cell"]')].find(visible)
    const item = [...lista.querySelectorAll('li')].find(visible)
    const fila = celda ?? item
    if (!(fila instanceof HTMLElement)) return 0
    return Math.round(fila.getBoundingClientRect().top - origen)
  })
}

async function disparar(
  page: Page,
  ancho: number,
  nombre: string,
): Promise<void> {
  await page.waitForTimeout(600)
  const desborde = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }))
  expect(
    desborde.scroll,
    `${nombre}-${ancho} desborda: scrollWidth ${desborde.scroll} > innerWidth ${desborde.inner}`,
  ).toBeLessThanOrEqual(desborde.inner)
  const opacidad = await page.evaluate(() => {
    const fila = document.querySelector('.fila-entrada')
    if (!(fila instanceof HTMLElement)) return '1'
    return getComputedStyle(fila).opacity
  })
  expect(opacidad, `${nombre}-${ancho} todavía entra`).toBe('1')
  await page.evaluate(() => {
    const main = document.querySelector('main')
    const cadena: { el: HTMLElement; ancho: number }[] = []
    if (main instanceof HTMLElement) {
      let nodo: HTMLElement | null = main
      while (nodo !== null) {
        cadena.push({ el: nodo, ancho: nodo.clientWidth })
        nodo = nodo.parentElement
      }
    }
    const vista = document.documentElement.clientWidth
    for (const item of cadena) {
      const medido = item.ancho
      item.el.style.setProperty('overflow', 'visible', 'important')
      item.el.style.setProperty('height', 'auto', 'important')
      item.el.style.setProperty('max-height', 'none', 'important')
      item.el.style.setProperty('flex', '0 0 auto', 'important')
      item.el.style.setProperty('width', `${medido}px`, 'important')
      item.el.style.setProperty('max-width', `${medido}px`, 'important')
    }
    document.documentElement.style.setProperty(
      'width',
      `${vista}px`,
      'important',
    )
    document.body.style.setProperty('width', `${vista}px`, 'important')
    document.body.style.setProperty('max-width', `${vista}px`, 'important')
  })
  await page.evaluate(
    () =>
      new Promise<void>((resolver) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolver())
        })
      }),
  )
  await page.screenshot({
    path: `${CARPETA}/${nombre}-${ancho}.png`,
    fullPage: true, // pragma: allowlist secret
    animations: 'disabled',
  })
}

async function subir(page: Page, contenido: string): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles({
    name: 'propuesta-ejemplo.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(contenido),
  })
}

function instalarFreno(page: Page): {
  (marca: string): { (): void; cortar: () => void }
  bloquear: (marca: string) => () => void
} {
  let marca: string | null = null
  let espera: Promise<void> = Promise.resolve()
  let abortarAlSoltar = false // pragma: allowlist secret
  const bloqueados = new Set<string>()
  page.route('**/_serverFn/**', async (route: Route) => {
    const nombre = decodificar(route.request().url())
    if ([...bloqueados].some((cada) => nombre.includes(cada))) {
      await route.abort('failed')
      return
    }
    const pedida = marca
    if (pedida !== null && nombre.includes(pedida)) {
      await espera
      if (abortarAlSoltar) {
        abortarAlSoltar = false // pragma: allowlist secret
        await route.abort('failed')
        return
      }
    }
    await route.continue()
  })
  const frenar = (siguiente: string) => {
    let soltar = () => {}
    marca = siguiente
    abortarAlSoltar = false // pragma: allowlist secret
    espera = new Promise<void>((resolver) => {
      soltar = resolver
    })
    const retener = () => {
      marca = null
      abortarAlSoltar = false // pragma: allowlist secret
      soltar()
    }
    retener.cortar = () => {
      abortarAlSoltar = true // pragma: allowlist secret
      marca = null
      soltar()
    }
    return retener
  }
  frenar.bloquear = (siguiente: string) => {
    bloqueados.add(siguiente)
    return () => {
      bloqueados.delete(siguiente)
    }
  }
  return frenar
}

function decodificar(url: string): string {
  const id = url.split('/_serverFn/')[1]?.split('?')[0] ?? ''
  try {
    return Buffer.from(decodeURIComponent(id), 'base64').toString('utf8')
  } catch {
    return ''
  }
}

function monto(centimos: number): string {
  const enteros = Math.trunc(centimos / 100)
  const decimales = String(centimos % 100).padStart(2, '0')
  return `${enteros}.${decimales}`
}

function lineaRvie(
  fila: {
    serie: string
    numero: number
    tipo: string
    dia: string
    docTipo: string
    doc: string
    nombre: string
    base: number
    igv: number
    total: number
  },
  periodo = '202603',
  mes = '03',
): string {
  const campos = Array.from({ length: 33 }, () => '')
  campos[0] = '20535643998'
  campos[1] = 'Distribuidora Salomon Pacifico S.A.C.'
  campos[2] = periodo
  campos[4] = `${fila.dia}/${mes}/2026`
  campos[6] = fila.tipo
  campos[7] = fila.serie
  campos[8] = String(fila.numero)
  campos[10] = fila.docTipo
  campos[11] = fila.doc
  campos[12] = fila.nombre
  campos[14] = monto(fila.base)
  campos[16] = monto(fila.igv)
  campos[25] = monto(fila.total)
  campos[26] = 'PEN'
  return campos.join('|')
}

const NOMBRES = [
  'COMERCIALIZADORA DE ABARROTES Y PRODUCTOS DE LIMPIEZA DEL PACIFICO SUR S.A.C.',
  'DISTRIBUIDORA EJEMPLO DE BEBIDAS Y ALIMENTOS NO PERECIBLES DEL NORTE S.A.C.',
  'INVERSIONES EJEMPLO SAN JUAN DE LURIGANCHO Y ATE VITARTE S.A.C.',
  'BODEGA EJEMPLO LOS OLIVOS CON RAZON SOCIAL LARGA PARA LA FILA',
]

function filasDelMes(cantidad = 28): {
  serie: string
  numero: number
  tipo: string
  dia: string
  docTipo: string
  doc: string
  nombre: string
  base: number
  igv: number
  total: number
}[] {
  return Array.from({ length: cantidad }, (_, indice) => {
    const numero = indice + 1
    const base = 8_000_000 + indice * 125_000
    const igv = Math.round(base * 0.18)
    return {
      serie: numero % 5 === 0 ? 'B001' : 'F001',
      numero,
      tipo: numero % 5 === 0 ? '03' : '01',
      dia: String((indice % 28) + 1).padStart(2, '0'),
      docTipo: numero % 5 === 0 ? '1' : '6',
      doc: numero % 5 === 0 ? '45678901' : '20100070970',
      nombre: `${NOMBRES[indice % NOMBRES.length]} ${numero}`,
      base,
      igv,
      total: base + igv,
    }
  })
}

function propuestaLarga(): string {
  return [
    MARCA,
    ...filasDelMes(90).map((fila) => lineaRvie(fila, '202604', '04')),
  ].join('\n')
}

function propuestaVentas(conDiferencias: boolean): string {
  const filas = filasDelMes()
  if (conDiferencias) {
    const primera = filas[0]
    if (primera) primera.igv = primera.igv + 100
    if (primera) primera.total = primera.base + primera.igv
    filas.pop()
    filas.push({
      serie: 'F001',
      numero: 900,
      tipo: '01',
      dia: '20',
      docTipo: '6',
      doc: '20100070970',
      nombre: 'SOLO EN SUNAT EJEMPLO CON RAZON SOCIAL LARGA S.A.C.',
      base: 10_000_000,
      igv: 1_800_000,
      total: 11_800_000,
    })
  }
  return [MARCA, ...filas.map((fila) => lineaRvie(fila))].join('\n')
}

function lineaRce(fila: {
  numero: number
  nombre: string
  base: number
  igv: number
}): string {
  const campos = Array.from({ length: 26 }, () => '')
  campos[0] = '20535643998'
  campos[2] = '202603'
  campos[4] = '11/03/2026'
  campos[6] = '01'
  campos[7] = 'E001'
  campos[9] = String(fila.numero)
  campos[11] = '6'
  campos[12] = '20100070970'
  campos[13] = fila.nombre
  campos[14] = monto(fila.base)
  campos[15] = monto(fila.igv)
  campos[24] = monto(fila.base + fila.igv)
  campos[25] = 'PEN'
  return campos.join('|')
}

function propuestaCompras(conRechazadas: boolean): string {
  const buenas = [1, 2, 3, 4, 5, 6].map((numero) =>
    lineaRce({
      numero,
      nombre: `${NOMBRES[numero % NOMBRES.length]} PROVEEDOR ${numero}`,
      base: 5_000_000 + numero * 250_000,
      igv: 900_000 + numero * 45_000,
    }),
  )
  if (!conRechazadas) return [MARCA, ...buenas].join('\n')
  return [
    MARCA,
    buenas[0] ?? '',
    'linea rechazada de ejemplo, no es una fila del anexo',
    buenas[1] ?? '',
    'otro rechazo de ejemplo',
    buenas[2] ?? '',
  ].join('\n')
}

async function sembrarMesDeEjemplo(): Promise<void> {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  const aplicacion = initializeApp(
    { projectId: 'demo-suitpay' },
    `capturas-sire-${randomUUID()}`,
  )
  try {
    const base = getFirestore(aplicacion)
    for (const fila of filasDelMes()) {
      const dia = Number(fila.dia)
      await base
        .collection('comprobantes')
        .doc(`sire-ui-${fila.serie}-${fila.numero}`)
        .set({
          estado: 'aceptado',
          tipoDocumento: fila.tipo === '01' ? 'factura' : 'boleta',
          serie: fila.serie,
          numero: fila.numero,
          cliente: {
            tipoDocumento: fila.docTipo === '6' ? 'RUC' : 'DNI',
            numeroDocumento: fila.doc,
            denominacion: fila.nombre,
            direccion: null,
            eventual: false, // pragma: allowlist secret
          },
          lineas: [],
          total: fila.total,
          desglose: {
            baseImponibleCentimos: fila.base,
            igvCentimos: fila.igv,
            exoneradoCentimos: 0,
            inafectoCentimos: 0,
            icbperCentimos: 0,
            totalCentimos: fila.total,
          },
          emitidoEn: Timestamp.fromDate(
            new Date(Date.UTC(2026, 2, dia, 15, 0, 0)),
          ),
          vendedorId: 'admin-de-prueba',
        })
    }
  } finally {
    await deleteApp(aplicacion)
  }
}

async function sembrarTicketPendiente(): Promise<void> {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  const aplicacion = initializeApp(
    { projectId: 'demo-suitpay' },
    `capturas-ticket-${randomUUID()}`,
  )
  try {
    const base = getFirestore(aplicacion)
    await base.collection('sire_rvie').doc('2026-03').delete()
    await base.collection('sire_rce').doc('2026-03').delete()
    await base.collection('sire_rvie').doc('2026-04').delete()
    await base.collection('sire_rce').doc('2026-04').delete()
    await base
      .collection('sire_rvie')
      .doc('2026-02')
      .set({
        periodo: '2026-02',
        origen: 'api',
        importadoEn: '2026-03-09T15:22:00.000Z',
        importadoPor: 'admin-de-prueba',
        ticket: '202602000000001-EJEMPLO',
        pendiente: true, // pragma: allowlist secret
        filas: [
          {
            serie: 'F001',
            numero: '1',
            nombreCliente: 'DATOS DE EJEMPLO',
            fechaEmision: '01/02/2026',
            totalCentimos: 11_800,
            tipoComprobante: '01',
          },
        ],
      })
  } finally {
    await deleteApp(aplicacion)
  }
}

async function sembrarMesLargo(): Promise<void> {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  const aplicacion = initializeApp(
    { projectId: 'demo-suitpay' },
    `capturas-largo-${randomUUID()}`,
  )
  try {
    const base = getFirestore(aplicacion)
    for (const fila of filasDelMes(90)) {
      const dia = Number(fila.dia)
      await base
        .collection('comprobantes')
        .doc(`sire-ui-abril-${fila.serie}-${fila.numero}`)
        .set({
          estado: 'aceptado',
          tipoDocumento: fila.tipo === '01' ? 'factura' : 'boleta',
          serie: fila.serie,
          numero: fila.numero,
          cliente: {
            tipoDocumento: fila.docTipo === '6' ? 'RUC' : 'DNI',
            numeroDocumento: fila.doc,
            denominacion: `DATOS DE EJEMPLO ${fila.nombre}`,
            direccion: null,
            eventual: false, // pragma: allowlist secret
          },
          lineas: [],
          total: fila.total,
          desglose: {
            baseImponibleCentimos: fila.base,
            igvCentimos: fila.igv,
            exoneradoCentimos: 0,
            inafectoCentimos: 0,
            icbperCentimos: 0,
            totalCentimos: fila.total,
          },
          emitidoEn: Timestamp.fromDate(
            new Date(Date.UTC(2026, 3, dia, 15, 0, 0)),
          ),
          vendedorId: 'admin-de-prueba',
        })
    }
  } finally {
    await deleteApp(aplicacion)
  }
}

function leeme(alturas: Record<string, number>): string {
  const linea = (clave: string) =>
    alturas[clave] === undefined ? 'sin medir' : `${alturas[clave]} px`
  return `# SIRE · capturas ronda 3

Datos de ejemplo. Ninguna captura llama a SUNAT: «Pedir a SUNAT» se aborta en el navegador.
Cada archivo es \`<estado>-<ancho>.png\`. Página completa, animaciones en el estado final (\`animations: 'disabled'\`) y 600 ms de espera. Antes de abrir el scroll se comprueba \`scrollWidth <= innerWidth\`.
El diálogo de reemplazo también está en \`credenciales-confirmar-dialogo-<ancho>.png\` porque la página completa aplana el \`<dialog>\` nativo.

Alto de cabecera (borde superior de \`main\` hasta la primera fila). Antes, medido por Nova en la ronda 2: Ventas 1280 ≈ 297 px, Compras 1280 ≈ 350 px.

| Libro | 1280 | 1366 | 1440 | 768 | 390 |
| --- | --- | --- | --- | --- | --- |
| Ventas | ${linea('ventas-1280')} | ${linea('ventas-1366')} | ${linea('ventas-1440')} | ${linea('ventas-768')} | ${linea('ventas-390')} |
| Compras | ${linea('compras-1280')} | ${linea('compras-1366')} | ${linea('compras-1440')} | ${linea('compras-768')} | ${linea('compras-390')} |

| Punto | Qué cambió | Archivo | Captura |
| --- | --- | --- | --- |
| N1 | Bajo \`lg\`, Diferencias es una tarjeta de dos líneas: comprobante y chip arriba; SUNAT, SuitPay y Dif. abajo, cada cifra con etiqueta \`text-xs\` | \`src/features/sire/panel.tsx\` | \`avisos-con-datos-768.png\`, \`avisos-con-datos-390.png\` |
| N2 | Cabecera y filas comparten una plantilla con subgrid. Estado queda en 11rem: en 9.5rem el chip «Falta en SuitPay» se montaba sobre el total | \`src/features/sire/panel.tsx\` | \`ventas-filtro-1280.png\`, \`ventas-con-datos-1280.png\`, \`compras-con-datos-1366.png\` |
| N3 | Una línea «Último cruce …», el filtro a la derecha. Sin «Ver diferencias» ni el conteo repetido. El botón visible dice «Proveedor» | \`src/features/sire/panel.tsx\` | \`ventas-con-datos-1280.png\`, \`compras-con-datos-1280.png\` |
| N4 | El contador cuenta filas con chip, y «y N que faltan en SUNAT» abre Diferencias | \`src/features/sire/resumen.ts\`, \`src/features/sire/panel.tsx\` | \`ventas-diferencias-1280.png\`, \`ventas-filtro-1280.png\` |
| N5 | Periodo no se muestra en Credenciales | \`src/features/sire/panel.tsx\` | \`credenciales-sin-configurar-1280.png\`, \`credenciales-configurada-390.png\` |
| N6 | Si la lectura falla queda solo la banda. El borde del campo con error es \`border-aviso\`, sin el gris debajo. El error de validación no se repite en un alert | \`src/features/sire/errores-ui.ts\`, \`src/features/sire/panel.tsx\` | \`credenciales-error-lectura-1280.png\`, \`credenciales-validacion-1280.png\` |
| N7 | \`accion !== null\` cuenta como carga: esqueleto, sin el vacío, filas atenuadas | \`src/features/sire/panel.tsx\` | \`ventas-cargando-1280.png\`, \`compras-importando-1280.png\` |
| N8 | «1 comprobante». «a. m.» con espacio de no separación y sin punto doble | \`src/features/sire/resumen.ts\`, \`src/features/sire/panel.tsx\` | \`ventas-ticket-1280.png\`, \`credenciales-confirmar-dialogo-1280.png\` |
| N9 | El hub dice «diferencias», igual que la pestaña | \`src/routes/administracion/index.tsx\` | \`menu-admin-1280.png\` |
| N10 | El error de credenciales lleva a Credenciales como acción principal. El párrafo largo queda en \`details\`. La banda genérica es la captura; el párrafo corto y el detalle los afirma el test de dominio, porque el kit no dispara \`secreto_sol_no_provisionado\` | \`src/features/sire/errores-ui.ts\`, \`src/features/sire/panel.tsx\` | \`ventas-error-sunat-1280.png\` |
| N11 | La tabla usa \`rowgroup\` entre la tabla y las filas. El nombre de la lista estrecha está en el \`ul\`, que ya es una lista | \`src/features/sire/panel.tsx\` | \`ventas-con-datos-1280.png\`, \`ventas-con-datos-390.png\` |
| N12 | \`accept\` vuelve a incluir \`.zip\`. El ZIP se abre en el servidor con \`textoDeZip\`, el mismo que usa la descarga. El lector de campos del TXT no cambió | \`src/features/sire/panel.tsx\`, \`src/server/sire/zip.ts\`, \`src/features/sire/sire.funciones.ts\` | \`ventas-vacio-1280.png\` |
| N13 | A 390, «Libro» y «Tipo» van en la misma línea que su selector | \`src/features/sire/panel.tsx\` | \`avisos-con-datos-390.png\` |

M6, el título «Éxito» y el Campo compacto siguen diferidos, como aceptó Nova.
Anchos: 1280, 1366, 1440, 768 y 390.
`
}
