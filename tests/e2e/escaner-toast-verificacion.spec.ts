import { expect, test } from '@playwright/test'
import { initializeApp, getApps } from 'firebase-admin/app'
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore'

const MENSAJE_PEDIDO = 'Faltan datos o alguno no es válido. Revisa el pedido.'
const MENSAJE_VERIFICACION =
  'No se pudo verificar el cobro. Vuelve a intentarlo.'

function base() {
  process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:8080'
  process.env['GOOGLE_CLOUD_PROJECT'] = 'demo-suitpay' // pragma: allowlist secret
  const app =
    getApps()[0] ?? initializeApp({ projectId: 'demo-suitpay' }) // pragma: allowlist secret
  return getFirestore(app)
}

async function sembrarCobroBbva(): Promise<void> {
  const db = base()
  const hoy = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  await db.collection('usuarios').doc('cajero-demo').set(
    { sucursal: 'lampa', rol: 'cajero', activo: true }, // pragma: allowlist secret
    { merge: true }, // pragma: allowlist secret
  )
  await db.collection('daily_payments').doc('bbva-4120').set({
    amount: 41.2,
    paymentMethod: 'bbva',
    transactionCode: '77881234',
    paymentTime: '11:20',
    paymentDate: hoy,
    sucursal: 'lampa',
    userId: 'cajero-demo',
    source: 'gemini',
    destinatarioIdentificado: false, // pragma: allowlist secret
    confidence: 96,
    manualVerified: false, // pragma: allowlist secret
    createdAt: Timestamp.fromMillis(Date.now()),
  })
}

async function entrarComoCajero(page: import('@playwright/test').Page) {
  await page.goto('/acceso')
  await page.getByLabel('Correo').fill('cajero@suitpay.local')
  await page.getByLabel('Contraseña').fill('cajero123')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.waitForURL(/\/scanner/, { timeout: 20_000 })
}

function seCruzan(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return !(
    a.x + a.width <= b.x ||
    a.x >= b.x + b.width ||
    a.y + a.height <= b.y ||
    a.y >= b.y + b.height
  )
}

test.describe.configure({ mode: 'serial' })

test('el toast de verificación manual no muestra el mensaje de pedido', async ({
  page,
}) => {
  await sembrarCobroBbva()
  await entrarComoCajero(page)
  const tarjeta = page.locator('article').filter({ hasText: 'S/ 41.20' }).first()
  await expect(tarjeta.getByText('Destinatario no identificado')).toBeVisible()
  await base()
    .collection('usuarios')
    .doc('cajero-demo')
    .set({ sucursal: FieldValue.delete() }, { merge: true }) // pragma: allowlist secret
  await tarjeta
    .getByRole('button', { name: 'Verificación manual del destinatario' })
    .click()
  const toast = page.locator('[data-sileo-toast]')
  await expect(toast).toContainText(MENSAJE_VERIFICACION)
  await expect(toast).not.toContainText(MENSAJE_PEDIDO)
  await base()
    .collection('usuarios')
    .doc('cajero-demo')
    .set({ sucursal: 'lampa' }, { merge: true }) // pragma: allowlist secret
})

for (const ancho of [768, 390] as const) {
  test(`a ${ancho} el toast no se cruza con el botón de escaneo`, async ({
    page,
  }) => {
    await page.setViewportSize({
      width: ancho,
      height: ancho === 390 ? 844 : 1024,
    })
    await sembrarCobroBbva()
    await entrarComoCajero(page)
    const tarjeta = page.locator('article').filter({ hasText: 'S/ 41.20' }).first()
    await expect(tarjeta.getByText('Destinatario no identificado')).toBeVisible()
    await base()
      .collection('usuarios')
      .doc('cajero-demo')
      .set({ sucursal: FieldValue.delete() }, { merge: true }) // pragma: allowlist secret
    await tarjeta
      .getByRole('button', { name: 'Verificación manual del destinatario' })
      .click()
    const toast = page.locator('[data-sileo-toast]')
    await expect(toast).toContainText(MENSAJE_VERIFICACION)
    const cajaToast = await toast.boundingBox()
    const cajaBoton = await page.locator('[data-boton-escanear]').boundingBox()
    expect(cajaToast).not.toBeNull()
    expect(cajaBoton).not.toBeNull()
    expect(seCruzan(cajaToast!, cajaBoton!)).toBe(false) // pragma: allowlist secret
    expect(cajaToast!.y).toBeGreaterThanOrEqual(cajaBoton!.y + cajaBoton!.height)
    await base()
      .collection('usuarios')
      .doc('cajero-demo')
      .set({ sucursal: 'lampa' }, { merge: true }) // pragma: allowlist secret
  })
}
