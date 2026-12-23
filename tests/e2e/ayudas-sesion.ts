import { randomUUID } from 'node:crypto'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import type { Page } from '@playwright/test'

/**
 * Dejar al navegador con una sesión de vendedor válida.
 *
 * ## Por qué esto es necesario y por qué es incómodo
 *
 * La emisión está cerrada a quien no tenga rol y esté activo (FR-003), así que sin
 * sesión el botón de emitir queda inhabilitado y no hay venta que probar.
 *
 * Ya existe `/acceso` (T173). Esta ayuda sigue inyectando sesión en el emulador
 * e2e porque Playwright aún depende de la Emulator Suite (T022). Cuando e2e
 * pase a cloud o use la pantalla de acceso, **borrar este archivo** y entrar
 * con correo/contraseña.
 *
 * ## Por qué un token a medida y no usuario con contraseña
 *
 * El rol viaja en las reivindicaciones del token, no en un documento, y eso es una
 * decisión de coste: leerlas no cuesta ninguna lectura de Firestore. Un alta normal
 * produce un token sin rol, y el vendedor quedaría bloqueado por no tener rol
 * asignado. Con un token a medida las reivindicaciones van dentro desde el primer
 * momento, que es como llegan en producción una vez el administrador asigna el rol.
 */

const AUTH_EMULADOR = '127.0.0.1:9099'
const PROYECTO = 'demo-suitpay'
export const VENDEDOR_E2E = {
  uid: 'vendedor-de-prueba',
  correo: 'vendedor@ejemplo.pe',
  clave: 'prueba-1234',
} as const

interface SesionInyectable {
  readonly idToken: string
  readonly refreshToken: string
}

/** Mintea un token con rol de vendedor y lo canjea por credenciales de sesión. */
async function credencialesDeVendedor(
  apiKey: string,
): Promise<SesionInyectable> {
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = AUTH_EMULADOR

  // Con AUTH emulator no hace falta credencial real (firebase-admin v14
  // rechaza claves placeholder).
  const aplicacion = initializeApp(
    { projectId: PROYECTO },
    `e2e-${randomUUID()}`,
  )

  try {
    const auth = getAuth(aplicacion)

    // Idempotente a propósito: la prueba corre en dos proyectos de Playwright
    // —escritorio y móvil— y en paralelo, así que el usuario puede existir ya.
    try {
      await auth.getUser(VENDEDOR_E2E.uid)
    } catch {
      try {
        await auth.createUser({
          uid: VENDEDOR_E2E.uid,
          email: VENDEDOR_E2E.correo,
          password: VENDEDOR_E2E.clave,
        })
      } catch (creacion: unknown) {
        const codigo =
          typeof creacion === 'object' &&
          creacion !== null &&
          'code' in creacion &&
          typeof creacion.code === 'string'
            ? creacion.code
            : ''
        if (
          codigo !== 'auth/uid-already-exists' &&
          codigo !== 'auth/email-already-exists'
        ) {
          throw creacion
        }
      }
    }
    await auth.setCustomUserClaims(VENDEDOR_E2E.uid, {
      rol: 'vendedor',
      activo: true,
    })

    const tokenAMedida = await auth.createCustomToken(VENDEDOR_E2E.uid, {
      rol: 'vendedor',
      activo: true,
    })

    const respuesta = await fetch(
      `http://${AUTH_EMULADOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: tokenAMedida, returnSecureToken: true }),
      },
    )

    if (!respuesta.ok) {
      throw new Error(
        `El emulador rechazó el token a medida: ${respuesta.status} ${await respuesta.text()}`,
      )
    }

    const datos = (await respuesta.json()) as {
      idToken: string
      refreshToken: string
    }

    return { idToken: datos.idToken, refreshToken: datos.refreshToken }
  } finally {
    await deleteApp(aplicacion)
  }
}

/**
 * Siembra la sesión antes de que arranque la aplicación.
 *
 * Tiene que ser un guion de inicialización y no una llamada después de cargar: el
 * SDK lee la sesión guardada al construirse, y para entonces ya tiene que estar.
 */
export async function sembrarSesionDeVendedor(pagina: Page): Promise<void> {
  const apiKey = process.env['VITE_FIREBASE_API_KEY'] ?? 'clave-de-emulador'
  const { idToken, refreshToken } = await credencialesDeVendedor(apiKey)

  await pagina.addInitScript(
    ({
      idToken: token,
      refreshToken: refresco,
      apiKey: clave,
      uid,
      correo,
    }) => {
      const usuario = {
        uid,
        email: correo,
        emailVerified: false, // pragma: allowlist secret
        isAnonymous: false, // pragma: allowlist secret
        providerData: [],
        stsTokenManager: {
          refreshToken: refresco,
          accessToken: token,
          // Una hora, que es lo que dura un token de Firebase. Si estuviera
          // caducado el SDK lo renovaría contra el emulador, que también vale,
          // pero añadiría una espera al arranque de cada prueba.
          expirationTime: Date.now() + 3_600_000,
        },
        createdAt: String(Date.now()),
        lastLoginAt: String(Date.now()),
        apiKey: clave,
        appName: '[DEFAULT]',
      }

      window.localStorage.setItem(
        `firebase:authUser:${clave}:[DEFAULT]`,
        JSON.stringify(usuario),
      )
    },
    {
      idToken,
      refreshToken,
      apiKey,
      uid: VENDEDOR_E2E.uid,
      correo: VENDEDOR_E2E.correo,
    },
  )
}

/**
 * Dos pruebas pueden pasar el `getUser` a la vez y las dos intentan crear.
 * Si la otra ganó, el emulador responde que el uid o el correo ya existen.
 */
async function crearUsuarioSiFalta(opciones: {
  uid: string
  email: string
  password: string
  crear: (datos: {
    uid: string
    email: string
    password: string
  }) => Promise<unknown>
}): Promise<void> {
  try {
    await opciones.crear({
      uid: opciones.uid,
      email: opciones.email,
      password: opciones.password,
    })
  } catch (creacion: unknown) {
    const codigo =
      typeof creacion === 'object' &&
      creacion !== null &&
      'code' in creacion &&
      typeof creacion.code === 'string'
        ? creacion.code
        : ''
    const mensaje = creacion instanceof Error ? creacion.message : ''
    const yaExiste =
      codigo === 'auth/uid-already-exists' ||
      codigo === 'auth/email-already-exists' ||
      /already exists/i.test(mensaje)
    if (!yaExiste) throw creacion
  }
}

export const ADMIN_E2E = {
  uid: 'admin-de-prueba',
  correo: 'admin@ejemplo.pe',
  clave: 'prueba-1234',
} as const

/** Crea un administrador en el emulador de Auth y entra por /acceso. */
export async function entrarComoAdministradorE2E(pagina: Page): Promise<void> {
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = AUTH_EMULADOR
  const aplicacion = initializeApp(
    { projectId: PROYECTO },
    `e2e-admin-${randomUUID()}`,
  )
  try {
    const auth = getAuth(aplicacion)
    try {
      await auth.getUser(ADMIN_E2E.uid)
    } catch {
      await crearUsuarioSiFalta({
        uid: ADMIN_E2E.uid,
        email: ADMIN_E2E.correo,
        password: ADMIN_E2E.clave,
        crear: (datos) => auth.createUser(datos),
      })
    }
    await auth.setCustomUserClaims(ADMIN_E2E.uid, {
      rol: 'administrador',
      activo: true,
    })
  } finally {
    await deleteApp(aplicacion)
  }
  await pagina.goto('/acceso')
  await pagina.getByLabel('Correo').fill(ADMIN_E2E.correo)
  await pagina.getByLabel('Contraseña').fill(ADMIN_E2E.clave)
  await pagina.getByRole('button', { name: 'Entrar' }).click()
  await pagina.waitForURL(/\/administracion/, { timeout: 20_000 })
}

export const JEFE_E2E = {
  uid: 'jefe-de-prueba',
  correo: 'jefe@ejemplo.pe',
  clave: 'prueba-1234',
} as const

/** Crea un jefe en el emulador de Auth y entra por /acceso. */
export async function entrarComoJefeE2E(pagina: Page): Promise<void> {
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = AUTH_EMULADOR
  const aplicacion = initializeApp(
    { projectId: PROYECTO },
    `e2e-jefe-${randomUUID()}`,
  )
  try {
    const auth = getAuth(aplicacion)
    try {
      await auth.getUser(JEFE_E2E.uid)
    } catch {
      await crearUsuarioSiFalta({
        uid: JEFE_E2E.uid,
        email: JEFE_E2E.correo,
        password: JEFE_E2E.clave,
        crear: (datos) => auth.createUser(datos),
      })
    }
    await auth.setCustomUserClaims(JEFE_E2E.uid, {
      rol: 'jefe',
      activo: true,
    })
  } finally {
    await deleteApp(aplicacion)
  }
  await pagina.goto('/acceso')
  await pagina.getByLabel('Correo').fill(JEFE_E2E.correo)
  await pagina.getByLabel('Contraseña').fill(JEFE_E2E.clave)
  await pagina.getByRole('button', { name: 'Entrar' }).click()
  await pagina.waitForURL(/\/fichaje/, { timeout: 20_000 })
}

export const CAJERO_E2E = {
  uid: 'cajero-de-prueba',
  correo: 'cajero@ejemplo.pe',
  clave: 'prueba-1234',
} as const

/** Crea un cajero de Lampa en Auth y entra por /acceso. */
export async function entrarComoCajeroE2E(pagina: Page): Promise<void> {
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = AUTH_EMULADOR
  const aplicacion = initializeApp(
    { projectId: PROYECTO },
    `e2e-cajero-${randomUUID()}`,
  )
  try {
    const auth = getAuth(aplicacion)
    try {
      await auth.getUser(CAJERO_E2E.uid)
    } catch {
      await crearUsuarioSiFalta({
        uid: CAJERO_E2E.uid,
        email: CAJERO_E2E.correo,
        password: CAJERO_E2E.clave,
        crear: (datos) =>
          auth.createUser({ ...datos, displayName: 'Cajero' }),
      })
    }
    await auth.updateUser(CAJERO_E2E.uid, { displayName: 'Cajero' })
    await auth.setCustomUserClaims(CAJERO_E2E.uid, {
      rol: 'cajero',
      activo: true,
      sucursal: 'lampa',
    })
  } finally {
    await deleteApp(aplicacion)
  }
  await pagina.goto('/acceso')
  await pagina.getByLabel('Correo').fill(CAJERO_E2E.correo)
  await pagina.getByLabel('Contraseña').fill(CAJERO_E2E.clave)
  await pagina.getByRole('button', { name: 'Entrar' }).click()
  await pagina.waitForURL(/\/scanner/, { timeout: 20_000 })
}

export async function entrarComoVendedorE2E(pagina: Page): Promise<void> {
  const apiKey = process.env['VITE_FIREBASE_API_KEY'] ?? 'demo-api-key'
  await credencialesDeVendedor(apiKey)
  await pagina.goto('/acceso')
  await pagina.getByLabel('Correo').fill(VENDEDOR_E2E.correo)
  await pagina.getByLabel('Contraseña').fill(VENDEDOR_E2E.clave)
  await pagina.getByRole('button', { name: 'Entrar' }).click()
  await pagina.getByRole('combobox', { name: /Buscar producto/i }).waitFor({
    timeout: 20_000,
  })
}
