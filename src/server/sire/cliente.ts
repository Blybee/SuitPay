/**
 * Cliente del API SIRE. El navegador no llama a SUNAT (el manual dice que
 * el API no se consume desde el navegador, y CORS lo impide).
 *
 * OAuth: Manual SIRE Ventas v32, servicio 5.1.
 *   POST https://api-seguridad.sunat.gob.pe/v1/clientessol/{client_id}/oauth2/token/
 *   grant_type=password, scope=https://api-sire.sunat.gob.pe,
 *   username={RUC}{USUARIO}, password=Clave SOL.
 * El token trae expires_in (3600 en la prueba en vivo del 12/12/2026). Se
 * reusa en este proceso hasta un minuto antes de ese plazo. Dos tokens
 * conviven, pero la credencial la comparte otro sistema: no se pide uno
 * por request. Si api-sire responde 401 con un token recién emitido, el
 * alcance de la aplicación en SOL es Web y no Desktop.
 *
 * Propuesta RVIE: servicio 5.18 del mismo manual.
 *   GET https://api-sire.sunat.gob.pe/v1/contribuyente/migeigv/libros/rvie/propuesta/web/propuesta/{per}/exportapropuesta?codTipoArchivo=0
 * Propuesta RCE: Manual SIRE Compras v29, descarga de la propuesta.
 *   GET https://api-sire.sunat.gob.pe/v1/contribuyente/migeigv/libros/rce/propuesta/web/propuesta/{per}/exportacioncomprobantepropuesta?codTipoArchivo=0&codOrigenEnvio=2
 *   numSerieCDP y numCDP figuran como obligatorios en la tabla y a la vez
 *   el servicio es la descarga masiva. No se envían (NO VERIFICADO).
 * Ticket: servicio 5.16. Descarga: servicio 5.17 (compras: 5.32), misma URL
 *   .../rvierce/gestionprocesosmasivos/web/masivo/
 * La tabla de 5.16 marca codLibro y codOrigenEnvio obligatorios; el ejemplo
 * de evidencia no los trae. Se envían igual.
 */

import type { CredencialesSol } from './secretos.ts'
import { fallar } from '../errores.ts'
import { textoDeZip } from './zip.ts'

const SEGURIDAD = 'https://api-seguridad.sunat.gob.pe/v1/clientessol'
const SIRE = 'https://api-sire.sunat.gob.pe/v1/contribuyente/migeigv/libros'
const SCOPE = 'https://api-sire.sunat.gob.pe'
const LIBRO_RVIE = '140000'
const LIBRO_RCE = '080000'

const ESPERAS_MS = [400, 800, 1600] as const
/** Un minuto antes de expires_in. La prueba en vivo devolvió 3600 s. */
const MARGEN_TOKEN_MS = 60_000
const VIDA_POR_OMISION_S = 3_600

interface TokenEnMemoria {
  readonly valor: string
  readonly venceEn: number
}

export interface CredencialesConRuc extends CredencialesSol {
  readonly ruc: string
}

export interface TicketLeido {
  readonly estado: string | null
  readonly numTicket: string | null
  readonly codProceso: string | null
  readonly nombreArchivo: string | null
  readonly tipoArchivo: string | null
  readonly periodo: string | null
}

export type DescargaDePropuesta =
  | { readonly pendiente: true; readonly numTicket: string }
  | {
      readonly pendiente: false // pragma: allowlist secret
      readonly numTicket: string
      readonly texto: string
    }

export interface DependenciasDelCliente {
  readonly credenciales: () => Promise<CredencialesConRuc>
  readonly fetch: typeof fetch
  readonly dormir?: (ms: number) => Promise<void>
  readonly ahora?: () => number
  /** Cuántas veces se consulta el ticket antes de devolverlo como pendiente. */
  readonly consultasDeTicket?: number
}

function dormirPorDefecto(ms: number): Promise<void> {
  return new Promise((resolver) => {
    setTimeout(resolver, ms)
  })
}

function texto(valor: unknown): string | null {
  if (typeof valor === 'string' && valor.trim() !== '') return valor.trim()
  if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor)
  return null
}

function registroDe(json: unknown): Record<string, unknown> | null {
  if (typeof json !== 'object' || json === null) return null
  const raiz = json as Record<string, unknown>
  const registros = raiz['registros']
  if (Array.isArray(registros)) {
    const primero = registros[0]
    if (typeof primero === 'object' && primero !== null) {
      return primero as Record<string, unknown>
    }
  }
  return raiz
}

export function leerTicket(json: unknown): TicketLeido {
  const registro = registroDe(json)
  if (registro === null) {
    return {
      estado: null,
      numTicket: null,
      codProceso: null,
      nombreArchivo: null,
      tipoArchivo: null,
      periodo: null,
    }
  }
  const detalle =
    typeof registro['detalleTicket'] === 'object' &&
    registro['detalleTicket'] !== null
      ? (registro['detalleTicket'] as Record<string, unknown>)
      : {}
  const archivos = Array.isArray(registro['archivoReporte'])
    ? registro['archivoReporte']
    : []
  const archivo =
    typeof archivos[0] === 'object' && archivos[0] !== null
      ? (archivos[0] as Record<string, unknown>)
      : {}
  return {
    estado:
      texto(detalle['codEstadoEnvio']) ?? texto(registro['codEstadoEnvio']),
    numTicket: texto(registro['numTicket']) ?? texto(detalle['numTicket']),
    codProceso: texto(registro['codProceso']) ?? texto(registro['codProcesos']),
    nombreArchivo:
      texto(archivo['nomArchivoReporte']) ??
      texto(detalle['nomArchivoReporte']) ??
      texto(registro['nomArchivoReporte']),
    tipoArchivo:
      texto(archivo['codTipoArchivoReporte']) ??
      texto(archivo['codTipoAchivoReporte']) ??
      texto(registro['codTipoArchivoReporte']) ??
      texto(registro['codTipoAchivoReporte']),
    periodo: texto(registro['perTributario']),
  }
}

function numTicketDe(json: unknown): string | null {
  const leido = leerTicket(json)
  if (leido.numTicket !== null) return leido.numTicket
  if (typeof json !== 'object' || json === null) return null
  for (const valor of Object.values(json as Record<string, unknown>)) {
    if (typeof valor !== 'object' || valor === null) continue
    if (Array.isArray(valor)) {
      const primero = valor[0]
      if (typeof primero === 'object' && primero !== null) {
        const ticket = texto((primero as Record<string, unknown>)['numTicket'])
        if (ticket !== null) return ticket
      }
      continue
    }
    const ticket = texto((valor as Record<string, unknown>)['numTicket'])
    if (ticket !== null) return ticket
  }
  return null
}

export function urlToken(clientId: string): string {
  return `${SEGURIDAD}/${encodeURIComponent(clientId)}/oauth2/token/`
}

export function urlPeriodosOmisos(codLibro: string): string {
  return `${SIRE}/rvierce/padron/web/omisos/${codLibro}/periodos`
}

export function urlExportarRvie(periodoSunat: string): string {
  return `${SIRE}/rvie/propuesta/web/propuesta/${periodoSunat}/exportapropuesta?codTipoArchivo=0`
}

export function urlExportarRce(periodoSunat: string): string {
  return `${SIRE}/rce/propuesta/web/propuesta/${periodoSunat}/exportacioncomprobantepropuesta?codTipoArchivo=0&codOrigenEnvio=2`
}

export function urlConsultaTicket(opciones: {
  periodoSunat: string
  numTicket: string
  codLibro: string
}): string {
  const q = new URLSearchParams({
    perIni: opciones.periodoSunat,
    perFin: opciones.periodoSunat,
    page: '1',
    perPage: '1',
    numTicket: opciones.numTicket,
    codLibro: opciones.codLibro,
    codOrigenEnvio: '2',
  })
  return `${SIRE}/rvierce/gestionprocesosmasivos/web/masivo/consultaestadotickets?${q.toString()}`
}

export function urlDescarga(opciones: {
  nombre: string
  tipo: string
  periodoSunat: string
  codProceso: string
  numTicket: string
  codLibro: string
}): string {
  const q = new URLSearchParams({
    nomArchivoReporte: opciones.nombre,
    codTipoArchivoReporte: opciones.tipo,
    perTributario: opciones.periodoSunat,
    codProceso: opciones.codProceso,
    numTicket: opciones.numTicket,
    codLibro: opciones.codLibro,
  })
  return `${SIRE}/rvierce/gestionprocesosmasivos/web/masivo/archivoreporte?${q.toString()}`
}

function ticketListo(ticket: TicketLeido): boolean {
  return ticket.estado === '06' || ticket.estado?.toLowerCase() === 'terminado'
}

function sePuedeDescargar(ticket: TicketLeido): boolean {
  if (!ticketListo(ticket) || ticket.nombreArchivo === null) return false // pragma: allowlist secret
  if (ticket.codProceso === null) return true
  return ticket.codProceso === '3' || ticket.codProceso === '4'
}

export class ClienteSire {
  private tokenEnMemoria: TokenEnMemoria | null = null
  private readonly dormir: (ms: number) => Promise<void>
  private readonly ahora: () => number
  private readonly consultas: number

  constructor(private readonly deps: DependenciasDelCliente) {
    this.dormir = deps.dormir ?? dormirPorDefecto
    this.ahora = deps.ahora ?? (() => Date.now())
    this.consultas = deps.consultasDeTicket ?? 3
  }

  /** Pide token y consulta los periodos RVIE. No devuelve el cuerpo. */
  async probarConexion(): Promise<void> {
    const respuesta = await this.pedir(urlPeriodosOmisos(LIBRO_RVIE))
    await respuesta.body?.cancel()
  }

  async descargarRvie(periodoSunat: string): Promise<DescargaDePropuesta> {
    return this.descargar(
      urlExportarRvie(periodoSunat),
      periodoSunat,
      LIBRO_RVIE,
    )
  }

  async descargarRce(periodoSunat: string): Promise<DescargaDePropuesta> {
    return this.descargar(urlExportarRce(periodoSunat), periodoSunat, LIBRO_RCE)
  }

  async consultar(
    libro: 'rvie' | 'rce',
    periodoSunat: string,
    numTicket: string,
  ): Promise<DescargaDePropuesta> {
    const codLibro = libro === 'rvie' ? LIBRO_RVIE : LIBRO_RCE
    const ticket = await this.estadoDelTicket(periodoSunat, numTicket, codLibro)
    return this.materializar(ticket, periodoSunat, numTicket, codLibro)
  }

  private async descargar(
    urlExportacion: string,
    periodoSunat: string,
    codLibro: string,
  ): Promise<DescargaDePropuesta> {
    const respuesta = await this.pedir(urlExportacion)
    const bytes = new Uint8Array(await respuesta.arrayBuffer())
    if (esZip(bytes)) {
      return {
        pendiente: false, // pragma: allowlist secret
        numTicket: '',
        texto: textoDeZip(bytes),
      }
    }
    const json = JSON.parse(new TextDecoder().decode(bytes)) as unknown
    const numTicket = numTicketDe(json)
    if (numTicket === null) fallar('propuesta_no_interpretable')
    const ticket = await this.esperarTicket(periodoSunat, numTicket, codLibro)
    return this.materializar(ticket, periodoSunat, numTicket, codLibro)
  }

  private async esperarTicket(
    periodoSunat: string,
    numTicket: string,
    codLibro: string,
  ): Promise<TicketLeido> {
    let ultimo: TicketLeido = {
      estado: null,
      numTicket,
      codProceso: null,
      nombreArchivo: null,
      tipoArchivo: null,
      periodo: periodoSunat,
    }
    for (let i = 0; i < this.consultas; i++) {
      if (i > 0) await this.dormir(ESPERAS_MS[0])
      ultimo = await this.estadoDelTicket(periodoSunat, numTicket, codLibro)
      if (ticketListo(ultimo)) return ultimo
    }
    return ultimo
  }

  private async estadoDelTicket(
    periodoSunat: string,
    numTicket: string,
    codLibro: string,
  ): Promise<TicketLeido> {
    const respuesta = await this.pedir(
      urlConsultaTicket({ periodoSunat, numTicket, codLibro }),
    )
    const json = (await respuesta.json()) as unknown
    return leerTicket(json)
  }

  private async materializar(
    ticket: TicketLeido,
    periodoSunat: string,
    numTicket: string,
    codLibro: string,
  ): Promise<DescargaDePropuesta> {
    if (!sePuedeDescargar(ticket) || ticket.nombreArchivo === null) {
      return { pendiente: true, numTicket }
    }
    const respuesta = await this.pedir(
      urlDescarga({
        nombre: ticket.nombreArchivo,
        tipo: ticket.tipoArchivo ?? 'null',
        periodoSunat: ticket.periodo ?? periodoSunat,
        codProceso: ticket.codProceso ?? '3',
        numTicket,
        codLibro,
      }),
    )
    const bytes = new Uint8Array(await respuesta.arrayBuffer())
    const textoPlano = esZip(bytes)
      ? textoDeZip(bytes)
      : new TextDecoder('latin1').decode(bytes)
    return { pendiente: false, numTicket, texto: textoPlano } // pragma: allowlist secret
  }

  private async token(): Promise<{
    valor: string
    recienEmitido: boolean
  }> {
    const ahora = this.ahora()
    const guardado = this.tokenEnMemoria
    if (guardado !== null && ahora < guardado.venceEn) {
      return { valor: guardado.valor, recienEmitido: false } // pragma: allowlist secret
    }
    const credenciales = await this.deps.credenciales()
    const cuerpo = new URLSearchParams({
      grant_type: 'password',
      scope: SCOPE,
      client_id: credenciales.clientId,
      client_secret: credenciales.clientSecret,
      username: `${credenciales.ruc}${credenciales.usuarioSol}`,
      password: credenciales.claveSol,
    })
    let respuesta: Response
    try {
      respuesta = await this.deps.fetch(urlToken(credenciales.clientId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: cuerpo,
      })
    } catch {
      fallar('sire_no_disponible')
    }
    if (respuesta.status === 400 || respuesta.status === 401) {
      fallar('credenciales_sire_invalidas')
    }
    if (!respuesta.ok) fallar('sire_no_disponible')
    const json = (await respuesta.json()) as {
      access_token?: unknown
      expires_in?: unknown
    }
    if (typeof json.access_token !== 'string' || json.access_token === '') {
      fallar('credenciales_sire_invalidas')
    }
    const vidaMs = segundosDe(json.expires_in) * 1000
    const margen = Math.min(MARGEN_TOKEN_MS, Math.floor(vidaMs / 2))
    this.tokenEnMemoria = {
      valor: json.access_token,
      venceEn: ahora + vidaMs - margen,
    }
    return { valor: json.access_token, recienEmitido: true }
  }

  private async pedir(url: string): Promise<Response> {
    return this.enviar(url, true)
  }

  private async enviar(url: string, puedeRenovar: boolean): Promise<Response> {
    const acceso = await this.token()
    const respuesta = await this.conBackoff(url, acceso.valor)
    if (respuesta.status === 401) {
      this.tokenEnMemoria = null
      if (acceso.recienEmitido || !puedeRenovar) fallar('sire_alcance_desktop')
      return this.enviar(url, false) // pragma: allowlist secret
    }
    if (!respuesta.ok) fallar('sire_no_disponible')
    return respuesta
  }

  private async conBackoff(url: string, token: string): Promise<Response> {
    let respuesta: Response | null = null
    for (let intento = 0; intento <= ESPERAS_MS.length; intento++) {
      respuesta = await this.deps.fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json, application/zip, text/plain, */*',
        },
      })
      const reintentar = respuesta.status === 429 || respuesta.status >= 500
      if (!reintentar || intento === ESPERAS_MS.length) return respuesta
      await this.dormir(
        ESPERAS_MS[intento] ?? ESPERAS_MS[ESPERAS_MS.length - 1]!,
      )
    }
    return respuesta ?? fallar('sire_no_disponible')
  }
}

function segundosDe(valor: unknown): number {
  if (typeof valor === 'number' && Number.isFinite(valor) && valor > 0) {
    return valor
  }
  return VIDA_POR_OMISION_S
}

function esZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b
}
