/**
 * Credenciales SOL del SIRE.
 *
 * El valor vive en Secret Manager (secreto `SUITPAY_SOL_SIRE`) o, con los
 * emuladores, en la memoria de este proceso. No se escribe en Firestore, no
 * se registra en logs y la respuesta al navegador solo dice si está
 * configurado y desde cuándo.
 *
 * SuitPay no crea el secreto: la región (Ley 29733) y los Data Access audit
 * logs se confirman antes de la primera Clave SOL real. Guardar exige que
 * el secreto ya exista. La cuenta del runtime necesita, sobre ese secreto,
 * secrets.get y versions.list (viewer), versions.access (secretAccessor) y
 * versions.add (secretVersionAdder). No va en apphosting.yaml: se lee por
 * la API, no como variable de entorno.
 */

import { getApp } from 'firebase-admin/app'
import { projectIdDelEntorno } from '../firebase/project-id.ts'
import { fallar } from '../errores.ts'

export const ID_SECRETO_SOL = 'SUITPAY_SOL_SIRE'

export interface CredencialesSol {
  readonly usuarioSol: string
  readonly claveSol: string
  readonly clientId: string
  readonly clientSecret: string
}

/** Lo único que puede volver al navegador. */
export interface EstadoDeCredenciales {
  readonly configurada: boolean
  readonly actualizadaEn: string | null
}

export interface AlmacenDeSecretosSol {
  leer: () => Promise<CredencialesSol | null>
  estado: () => Promise<EstadoDeCredenciales>
  guardar: (credenciales: CredencialesSol) => Promise<EstadoDeCredenciales>
}

const VACIO: EstadoDeCredenciales = { configurada: false, actualizadaEn: null } // pragma: allowlist secret

export class AlmacenDeSecretosEnMemoria implements AlmacenDeSecretosSol {
  private actual: {
    credenciales: CredencialesSol
    actualizadaEn: string
  } | null = null

  constructor(private readonly ahora: () => Date = () => new Date()) {}

  async leer(): Promise<CredencialesSol | null> {
    return this.actual?.credenciales ?? null
  }

  async estado(): Promise<EstadoDeCredenciales> {
    if (this.actual === null) return VACIO
    return { configurada: true, actualizadaEn: this.actual.actualizadaEn }
  }

  async guardar(credenciales: CredencialesSol): Promise<EstadoDeCredenciales> {
    const actualizadaEn = this.ahora().toISOString()
    this.actual = { credenciales, actualizadaEn }
    return { configurada: true, actualizadaEn }
  }
}

interface DependenciasDelGestor {
  readonly projectId: string
  readonly token: () => Promise<string>
  readonly fetch: typeof fetch
}

export class AlmacenSecretManager implements AlmacenDeSecretosSol {
  constructor(private readonly deps: DependenciasDelGestor) {}

  private url(sufijo = ''): string {
    return `https://secretmanager.googleapis.com/v1/projects/${this.deps.projectId}/secrets/${ID_SECRETO_SOL}${sufijo}`
  }

  private async pedir(
    url: string,
    init: RequestInit,
  ): Promise<{ status: number; json: unknown }> {
    const token = await this.deps.token()
    const respuesta = await this.deps.fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...init.headers,
      },
    })
    const texto = await respuesta.text()
    let json: unknown = null
    if (texto !== '') {
      try {
        json = JSON.parse(texto) as unknown
      } catch {
        json = null
      }
    }
    if (respuesta.status === 403) fallar('secreto_sol_sin_permiso')
    return { status: respuesta.status, json }
  }

  private async existe(): Promise<boolean> {
    const respuesta = await this.pedir(this.url(), { method: 'GET' })
    if (respuesta.status === 404) return false // pragma: allowlist secret
    if (respuesta.status >= 200 && respuesta.status < 300) return true
    fallar('sire_no_disponible')
  }

  async estado(): Promise<EstadoDeCredenciales> {
    if (!(await this.existe())) return VACIO
    const respuesta = await this.pedir(this.url('/versions?pageSize=1'), {
      method: 'GET',
    })
    if (respuesta.status === 404) return VACIO
    if (respuesta.status < 200 || respuesta.status >= 300) {
      fallar('sire_no_disponible')
    }
    const versiones = versionesDe(respuesta.json)
    const ultima = versiones[0]
    if (ultima === undefined) return VACIO
    return { configurada: true, actualizadaEn: ultima }
  }

  async leer(): Promise<CredencialesSol | null> {
    if (!(await this.existe())) return null
    const respuesta = await this.pedir(this.url('/versions/latest:access'), {
      method: 'GET',
    })
    if (respuesta.status === 404) return null
    if (respuesta.status < 200 || respuesta.status >= 300) {
      fallar('sire_no_disponible')
    }
    return credencialesDe(respuesta.json)
  }

  async guardar(credenciales: CredencialesSol): Promise<EstadoDeCredenciales> {
    if (!(await this.existe())) fallar('secreto_sol_no_provisionado')
    const data = Buffer.from(JSON.stringify(credenciales), 'utf8').toString(
      'base64',
    )
    const respuesta = await this.pedir(this.url(':addVersion'), {
      method: 'POST',
      body: JSON.stringify({ payload: { data } }),
    })
    if (respuesta.status < 200 || respuesta.status >= 300) {
      fallar('sire_no_disponible')
    }
    const creada = textoDe(respuesta.json, 'createTime')
    return {
      configurada: true,
      actualizadaEn: creada ?? new Date().toISOString(),
    }
  }
}

function textoDe(json: unknown, clave: string): string | null {
  if (typeof json !== 'object' || json === null) return null
  const valor = (json as Record<string, unknown>)[clave]
  return typeof valor === 'string' && valor !== '' ? valor : null
}

function versionesDe(json: unknown): readonly string[] {
  if (typeof json !== 'object' || json === null) return []
  const lista = (json as Record<string, unknown>)['versions']
  if (!Array.isArray(lista)) return []
  return lista.flatMap((item) => {
    const momento = textoDe(item, 'createTime')
    return momento === null ? [] : [momento]
  })
}

function credencialesDe(json: unknown): CredencialesSol {
  const data = textoDe(
    typeof json === 'object' && json !== null
      ? (json as Record<string, unknown>)['payload']
      : null,
    'data',
  )
  if (data === null) fallar('fallo_inesperado')
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(data, 'base64').toString('utf8')) as unknown
  } catch {
    fallar('fallo_inesperado')
  }
  if (typeof parsed !== 'object' || parsed === null) fallar('fallo_inesperado')
  const cuerpo = parsed as Record<string, unknown>
  const usuarioSol = cuerpo['usuarioSol']
  const claveSol = cuerpo['claveSol']
  const clientId = cuerpo['clientId']
  const clientSecret = cuerpo['clientSecret']
  if (
    typeof usuarioSol !== 'string' ||
    typeof claveSol !== 'string' ||
    typeof clientId !== 'string' ||
    typeof clientSecret !== 'string'
  ) {
    fallar('fallo_inesperado')
  }
  return { usuarioSol, claveSol, clientId, clientSecret }
}

let memoriaDelProceso: AlmacenDeSecretosEnMemoria | undefined

/** En emulador, memoria del proceso. En nube, Secret Manager, sin crear el secreto. */
export function almacenDeSecretosSol(): AlmacenDeSecretosSol {
  const enEmulador =
    process.env['FIRESTORE_EMULATOR_HOST'] !== undefined ||
    process.env['VITE_USAR_EMULADORES'] === 'true'
  if (enEmulador) {
    memoriaDelProceso ??= new AlmacenDeSecretosEnMemoria()
    return memoriaDelProceso
  }
  const projectId = projectIdDelEntorno()
  if (projectId === undefined) fallar('secreto_sol_no_provisionado')
  return new AlmacenSecretManager({
    projectId,
    fetch,
    token: async () => {
      const credencial = getApp().options.credential
      if (credencial === undefined) fallar('secreto_sol_no_provisionado')
      const acceso = await credencial.getAccessToken()
      return acceso.access_token
    },
  })
}
