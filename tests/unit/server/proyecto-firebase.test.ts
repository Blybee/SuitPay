import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  exigirProjectId,
  projectIdDesdeEntorno,
} from '../../../scripts/proyecto-firebase.mjs'

const RAIZ = resolve(import.meta.dirname, '../../..')

const SCRIPTS_DE_NUBE = [
  'scripts/bootstrap-admin.mjs',
  'scripts/crear-jefe.mjs',
  'scripts/caducar-trazas.mjs',
  'scripts/publicar-catalogo.ts',
  'scripts/sembrar-parametros.ts',
] as const

describe('projectIdDesdeEntorno', () => {
  it('prioriza GOOGLE_CLOUD_PROJECT sobre el resto', () => {
    expect(
      projectIdDesdeEntorno({
        GOOGLE_CLOUD_PROJECT: 'empresa-suitpay',
        GCLOUD_PROJECT: 'otro',
        VITE_FIREBASE_PROJECT_ID: 'cliente',
      }),
    ).toBe('empresa-suitpay')
  })

  it('usa GCLOUD_PROJECT si falta GOOGLE_CLOUD_PROJECT', () => {
    expect(
      projectIdDesdeEntorno({
        GCLOUD_PROJECT: 'via-gcloud',
        VITE_FIREBASE_PROJECT_ID: 'cliente',
      }),
    ).toBe('via-gcloud')
  })

  it('cae a VITE_FIREBASE_PROJECT_ID si no hay vars de Google Cloud', () => {
    expect(
      projectIdDesdeEntorno({
        VITE_FIREBASE_PROJECT_ID: 'desde-vite',
      }),
    ).toBe('desde-vite')
  })

  it('ignora cadenas vacías o solo espacios', () => {
    expect(
      projectIdDesdeEntorno({
        GOOGLE_CLOUD_PROJECT: '   ',
        VITE_FIREBASE_PROJECT_ID: 'valido',
      }),
    ).toBe('valido')
  })

  it('devuelve undefined si no hay ninguna fuente', () => {
    expect(projectIdDesdeEntorno({})).toBeUndefined()
  })
})

describe('exigirProjectId', () => {
  it('falla si el entorno no nombra un proyecto', () => {
    const errores: string[] = []
    const originalError = console.error
    const originalExit = process.exit
    console.error = ((mensaje?: unknown) => {
      errores.push(String(mensaje))
    }) as typeof console.error
    process.exit = ((codigo?: number) => {
      throw new Error(`exit:${codigo ?? 0}`)
    }) as typeof process.exit

    try {
      expect(() => exigirProjectId({})).toThrow('exit:1')
      expect(errores.join('\n')).toMatch(/No hay proyecto Firebase por omisión/)
    } finally {
      console.error = originalError
      process.exit = originalExit
    }
  })
})

describe('configuración Firebase sin projectId fijo', () => {
  it('los CLI de nube exigen el projectId del entorno', () => {
    for (const archivo of SCRIPTS_DE_NUBE) {
      const texto = readFileSync(resolve(RAIZ, archivo), 'utf8')
      expect(texto, archivo).toMatch(/exigirProjectId/)
      expect(texto, archivo).not.toMatch(
        /VITE_FIREBASE_PROJECT_ID\s*\?\?\s*['"][^'"]+['"]/,
      )
      expect(texto, archivo).not.toMatch(
        /GCLOUD_PROJECT['\]]*\s*\?\?\s*['"][^'"]+['"]/,
      )
    }
  })

  it('.env.example deja vacía la config pública de Firebase', () => {
    const texto = readFileSync(resolve(RAIZ, '.env.example'), 'utf8')
    for (const clave of [
      'VITE_FIREBASE_API_KEY',
      'VITE_FIREBASE_AUTH_DOMAIN',
      'VITE_FIREBASE_PROJECT_ID',
      'VITE_FIREBASE_STORAGE_BUCKET',
      'VITE_FIREBASE_APP_ID',
      'GOOGLE_CLOUD_PROJECT',
    ]) {
      expect(texto, clave).toMatch(new RegExp(`^${clave}=$`, 'm'))
    }
  })

  it('firebase.json declara Email/Password y no declara Functions', () => {
    const firebase = JSON.parse(
      readFileSync(resolve(RAIZ, 'firebase.json'), 'utf8'),
    ) as {
      auth?: { providers?: { emailPassword?: boolean } }
      functions?: unknown
    }
    expect(firebase.auth?.providers?.emailPassword).toBe(true)
    expect(firebase.functions).toBeUndefined()
  })
})
