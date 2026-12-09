import { mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
import type { Page, Route } from '@playwright/test'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import {
  entrarComoAdministradorE2E,
  entrarComoJefeE2E,
} from './ayudas-sesion.ts'

/**
 * Kit de capturas para la revisión de UI. No corre en CI:
 * CAPTURAR_SIRE_UI=1 npx playwright test tests/e2e/sire-capturas.spec.ts --project=escritorio --workers=1
 *
 * Los TXT llevan la marca «DATOS DE EJEMPLO». No son propuestas reales.
 */

const CARPETA = '/cursor/stores/self/sire-ui-review'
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
  const freno = instalarFreno(page)

  await entrarComoAdministradorE2E(page)

  for (const vista of ANCHOS) {
    await page.setViewportSize({ width: vista.ancho, height: vista.alto })
    await page.goto('/administracion')
    await expect(page.getByRole('link', { name: 'SIRE' })).toBeVisible()
    await disparar(page, vista.ancho, 'menu-admin')

    await page.goto('/administracion/sire')
    await page.getByLabel('Periodo').fill(PERIODO)
    await expect(
      page.getByText('No hay propuesta de este periodo.'),
    ).toBeVisible()
    await disparar(page, vista.ancho, 'ventas-vacio')

    await page.getByRole('tab', { name: 'Compras (RCE)' }).click()
    await expect(
      page.getByText('No hay propuesta de este periodo.'),
    ).toBeVisible()
    await disparar(page, vista.ancho, 'compras-vacio')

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
    await expect(page.getByRole('alert')).toContainText('al menos 8 caracteres')
    await expect(page.getByText('al menos 8 caracteres').first()).toBeVisible()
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
    await expect(page.getByText('Credenciales guardadas')).toBeVisible({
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
    await page.locator('dialog[open]').screenshot({
      path: `${CARPETA}/credenciales-confirmar-${vista.ancho}.png`,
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
    await disparar(page, vista.ancho, 'ventas-con-datos')

    const soltar = freno('pedirRvieFn')
    await page.getByRole('button', { name: 'Pedir a SUNAT' }).click()
    await expect(page.getByText('Consultando SUNAT…')).toBeVisible()
    await disparar(page, vista.ancho, 'ventas-cargando')
    soltar()
    await expect(
      page.getByText(/SUNAT no respondió|credenciales inválidas/).first(),
    ).toBeVisible({
      timeout: 30_000,
    })
    await disparar(page, vista.ancho, 'ventas-error-sunat')
    await disparar(page, vista.ancho, 'ventas-toast-error')

    await subir(page, ventasConDiferencias)
    await expect(
      page.getByText('está en SUNAT y no en SuitPay.').first(),
    ).toBeVisible({ timeout: 20_000 })
    await expect(
      page.getByText('está en SuitPay y no en la propuesta de SUNAT.').first(),
    ).toBeVisible()
    await expect(page.getByText(/IGV distinto:/).first()).toBeVisible()
    await disparar(page, vista.ancho, 'ventas-diferencias')

    await page.getByRole('tab', { name: 'Avisos del cruce' }).click()
    await page.getByLabel('Tipo de aviso').selectOption('todos')
    await page.getByLabel('Buscar').fill('')
    await expect(page.getByText(/IGV distinto:/).first()).toBeVisible()
    await disparar(page, vista.ancho, 'avisos-con-datos')
    await page.getByLabel('Tipo de aviso').selectOption('monto')
    await expect(page.getByText(/IGV distinto:/).first()).toBeVisible()
    await expect(page.getByText('está en SUNAT y no en SuitPay.')).toHaveCount(
      0,
    )
    await disparar(page, vista.ancho, 'avisos-filtros')
    await page.getByLabel('Buscar').fill('ZZZ-NO-COINCIDE')
    await expect(
      page.getByText('Ningún aviso coincide con el filtro.'),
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
    await disparar(page, vista.ancho, 'compras-con-datos')

    await subir(page, comprasRechazadas)
    await expect(page.getByText(/líneas rechazadas/).first()).toBeVisible({
      timeout: 20_000,
    })
    await disparar(page, vista.ancho, 'compras-rechazadas')
    await page.getByRole('button', { name: 'Pedir a SUNAT' }).click()
    await expect(
      page.getByText(/SUNAT no respondió|credenciales inválidas/).first(),
    ).toBeVisible({
      timeout: 30_000,
    })
    await disparar(page, vista.ancho, 'compras-toast-error')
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
})

function disparar(page: Page, ancho: number, nombre: string): Promise<void> {
  return page.screenshot({
    path: `${CARPETA}/${nombre}-${ancho}.png`,
    // El diálogo nativo vive en la capa superior. La captura de página
    // completa lo aplana y se ve el formulario de atrás. El viewport muestra
    // el modal como lo ve quien lo abre.
    fullPage: nombre !== 'credenciales-confirmar',
  })
}

async function subir(page: Page, contenido: string): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles({
    name: 'propuesta-ejemplo.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(contenido),
  })
}

function instalarFreno(page: Page): (marca: string) => () => void {
  let marca: string | null = null
  let espera: Promise<void> = Promise.resolve()
  page.route('**/_serverFn/**', async (route: Route) => {
    const pedida = marca
    if (
      pedida !== null &&
      decodificar(route.request().url()).includes(pedida)
    ) {
      await espera
    }
    await route.continue()
  })
  return (siguiente: string) => {
    let soltar = () => {}
    marca = siguiente
    espera = new Promise<void>((resolver) => {
      soltar = resolver
    })
    return () => {
      marca = null
      soltar()
    }
  }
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

function lineaRvie(fila: {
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
}): string {
  const campos = Array.from({ length: 33 }, () => '')
  campos[0] = '20535643998'
  campos[1] = 'Distribuidora Salomon Pacifico S.A.C.'
  campos[2] = '202603'
  campos[4] = `${fila.dia}/03/2026`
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

function filasDelMes(): {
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
  return Array.from({ length: 28 }, (_, indice) => {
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
  return [MARCA, ...filas.map(lineaRvie)].join('\n')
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
