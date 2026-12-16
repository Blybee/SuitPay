/**
 * Lo que el panel SIRE le pide al servidor: guardar credenciales, importar
 * una propuesta y cruzarla. SuitPay no declara ni sube el registro.
 */

import { Timestamp } from 'firebase-admin/firestore'
import type { Firestore } from 'firebase-admin/firestore'
import { diaEnLima } from '../../domain/anulacion/ventana.ts'
import {
  limitesDelMesEnLima,
  periodoEsValido,
} from '../../domain/comprobantes/periodo-lima.ts'
import { codigoComprobanteSunat } from '../../domain/sire/catalogos.ts'
import { cruzarRce, cruzarRvie } from '../../domain/sire/cruce.ts'
import type {
  AvisoDeCruce,
  ComprobanteLocal,
  ProveedorLocal,
} from '../../domain/sire/cruce.ts'
import { fechaSunat, periodoSunat } from '../../domain/sire/fechas.ts'
import { clasificarTextoRce, parsearTextoRce } from '../../domain/sire/rce.ts'
import type { FilaRce } from '../../domain/sire/rce.ts'
import {
  lineaRvieDeComprobante,
  nombreArchivoRvie,
  parsearTextoRvie,
} from '../../domain/sire/rvie.ts'
import type { ComprobanteParaRvie, FilaRvie } from '../../domain/sire/rvie.ts'
import { fallar } from '../errores.ts'
import type { Comprobante } from '../emision/almacen.ts'
import { COLECCIONES, bd } from '../firebase/admin.ts'
import { empresaVigente } from './empresa.ts'
import type { EmpresaVigente } from './empresa.ts'
import { ClienteSire } from './cliente.ts'
import type { CredencialesConRuc, DescargaDePropuesta } from './cliente.ts'
import {
  guardarPropuestaRce,
  guardarPropuestaRvie,
  leerPropuestaRce,
  leerPropuestaRvie,
} from './persistencia.ts'
import type { PropuestaGuardada } from './persistencia.ts'
import { almacenDeSecretosSol } from './secretos.ts'
import type {
  AlmacenDeSecretosSol,
  CredencialesSol,
  EstadoDeCredenciales,
} from './secretos.ts'
import { zipDeTexto } from './zip.ts'

/** Aceptado o anulado. El resto (rechazado, pendiente, indeterminado, en curso) no entra al cruce. */
const ESTADOS_CRUZABLES = new Set(['aceptado', 'anulado'])

export interface VistaDeCredenciales extends EstadoDeCredenciales {
  readonly ruc: string
  readonly razonSocial: string
  readonly versionEmpresa: number
}

export interface ResultadoDeImportacion {
  readonly filas: number
  readonly comprobantes: readonly { serie: string; numero: string }[]
  readonly pendiente: boolean
  readonly ticket: string | null
  readonly avisos: readonly AvisoDeCruce[]
  readonly rechazadas: readonly { linea: number; motivo: string }[]
}

export interface ExportacionRvie {
  readonly nombre: string
  readonly zipBase64: string
  readonly lineas: number
  readonly omitidos: readonly { serie: string; numero: string }[]
}

function exigirPeriodo(periodo: string): void {
  if (!periodoEsValido(periodo)) fallar('peticion_invalida')
}

export async function verCredenciales(
  secretos: AlmacenDeSecretosSol = almacenDeSecretosSol(),
  base?: Firestore,
): Promise<VistaDeCredenciales> {
  const [estado, empresa] = await Promise.all([
    secretos.estado(),
    empresaVigente(base),
  ])
  return {
    configurada: estado.configurada,
    actualizadaEn: estado.actualizadaEn,
    ruc: empresa.ruc,
    razonSocial: empresa.razonSocial,
    versionEmpresa: empresa.version,
  }
}

export async function probarConexion(opciones?: {
  base?: Firestore
  cliente?: ClienteSire
}): Promise<{ conectado: true }> {
  const base = opciones?.base ?? bd()
  const cliente = opciones?.cliente ?? (await clienteConCredenciales(base))
  await cliente.probarConexion()
  return { conectado: true }
}

export async function guardarCredenciales(opciones: {
  credenciales: CredencialesSol
  autorId: string
  secretos?: AlmacenDeSecretosSol
  base?: Firestore
  momento?: Date
}): Promise<VistaDeCredenciales> {
  const secretos = opciones.secretos ?? almacenDeSecretosSol()
  const estado = await secretos.guardar(opciones.credenciales)
  const base = opciones.base ?? bd()
  await base.collection(COLECCIONES.auditoriaSire).add({
    accion: 'credenciales_reemplazadas',
    autorId: opciones.autorId,
    momento: (opciones.momento ?? new Date()).toISOString(),
  })
  const empresa = await empresaVigente(base)
  return {
    ...estado,
    ruc: empresa.ruc,
    razonSocial: empresa.razonSocial,
    versionEmpresa: empresa.version,
  }
}

export async function importarRvieDesdeTexto(opciones: {
  periodo: string
  texto: string
  autorId: string
  base?: Firestore
}): Promise<ResultadoDeImportacion> {
  exigirPeriodo(opciones.periodo)
  const filas = interpretar(() => parsearTextoRvie(opciones.texto))
  return persistirRvie(opciones, filas, 'archivo', null, false) // pragma: allowlist secret
}

export async function importarRceDesdeTexto(opciones: {
  periodo: string
  texto: string
  autorId: string
  base?: Firestore
}): Promise<ResultadoDeImportacion> {
  exigirPeriodo(opciones.periodo)
  const clasificado = clasificarTextoRce(opciones.texto)
  if (clasificado.filas.length === 0) fallar('propuesta_no_interpretable')
  const resultado = await persistirRce(
    opciones,
    clasificado.filas,
    'archivo',
    null,
    false, // pragma: allowlist secret
  )
  return { ...resultado, rechazadas: clasificado.rechazadas }
}

export async function importarRvieDesdeApi(opciones: {
  periodo: string
  autorId: string
  base?: Firestore
  cliente?: ClienteSire
}): Promise<ResultadoDeImportacion> {
  return importarDesdeApi(opciones, 'rvie')
}

export async function importarRceDesdeApi(opciones: {
  periodo: string
  autorId: string
  base?: Firestore
  cliente?: ClienteSire
}): Promise<ResultadoDeImportacion> {
  return importarDesdeApi(opciones, 'rce')
}

export async function consultarTicket(opciones: {
  libro: 'rvie' | 'rce'
  periodo: string
  autorId: string
  base?: Firestore
  cliente?: ClienteSire
}): Promise<ResultadoDeImportacion> {
  exigirPeriodo(opciones.periodo)
  const base = opciones.base ?? bd()
  const previa =
    opciones.libro === 'rvie'
      ? await leerPropuestaRvie(opciones.periodo, base)
      : await leerPropuestaRce(opciones.periodo, base)
  if (
    previa?.ticket === null ||
    previa?.ticket === undefined ||
    previa.ticket === ''
  ) {
    fallar('propuesta_pendiente')
  }
  const cliente = opciones.cliente ?? (await clienteConCredenciales(base))
  const descarga = await cliente.consultar(
    opciones.libro,
    periodoSunat(opciones.periodo),
    previa.ticket,
  )
  return aplicarDescarga(opciones, opciones.libro, descarga)
}

export async function avisosDelPeriodo(opciones: {
  periodo: string
  libro: 'rvie' | 'rce' | 'todos'
  base?: Firestore
}): Promise<readonly AvisoDeCruce[]> {
  exigirPeriodo(opciones.periodo)
  const base = opciones.base ?? bd()
  const partes: AvisoDeCruce[] = []
  if (opciones.libro !== 'rce') {
    const propuesta = await leerPropuestaRvie(opciones.periodo, base)
    if (propuesta !== null && !propuesta.pendiente) {
      const locales = await comprobantesLocales(opciones.periodo, base)
      partes.push(
        ...cruzarRvie({
          periodo: opciones.periodo,
          propuesta: propuesta.filas,
          locales,
        }),
      )
    }
  }
  if (opciones.libro !== 'rvie') {
    const propuesta = await leerPropuestaRce(opciones.periodo, base)
    if (propuesta !== null && !propuesta.pendiente) {
      const proveedores = await proveedoresDe(propuesta.filas, base)
      partes.push(
        ...cruzarRce({
          periodo: opciones.periodo,
          propuesta: propuesta.filas,
          proveedores,
        }),
      )
    }
  }
  return partes
}

export async function filasRvie(
  periodo: string,
  base?: Firestore,
): Promise<PropuestaGuardada<FilaRvie> | null> {
  exigirPeriodo(periodo)
  return leerPropuestaRvie(periodo, base)
}

export async function filasRce(
  periodo: string,
  base?: Firestore,
): Promise<PropuestaGuardada<FilaRce> | null> {
  exigirPeriodo(periodo)
  return leerPropuestaRce(periodo, base)
}

export async function exportarRvie(
  periodo: string,
  base?: Firestore,
): Promise<ExportacionRvie> {
  exigirPeriodo(periodo)
  const firestore = base ?? bd()
  const empresa = await empresaVigente(firestore)
  const locales = await comprobantesDelPeriodo(periodo, firestore)
  const omitidos: { serie: string; numero: string }[] = []
  const lineas: string[] = []
  for (const comprobante of locales) {
    if (
      comprobante.tipoDocumento !== 'boleta' &&
      comprobante.tipoDocumento !== 'factura'
    ) {
      continue
    }
    if (!ESTADOS_CRUZABLES.has(comprobante.estado)) continue
    if (comprobante.desglose == null || comprobante.numero === null) {
      omitidos.push({
        serie: comprobante.serie,
        numero: String(comprobante.numero ?? ''),
      })
      continue
    }
    lineas.push(
      lineaRvieDeComprobante(aFilaExportable(comprobante, empresa, periodo)),
    )
  }
  const nombre = nombreArchivoRvie(empresa.ruc, periodoSunat(periodo))
  const texto = `${lineas.join('\r\n')}${lineas.length > 0 ? '\r\n' : ''}`
  return {
    nombre,
    zipBase64: Buffer.from(zipDeTexto(nombre, texto)).toString('base64'),
    lineas: lineas.length,
    omitidos,
  }
}

export async function guardarProveedor(opciones: {
  numeroDocumento: string
  razonSocial: string
  tipoDocumento: string
  base?: Firestore
}): Promise<void> {
  const numero = opciones.numeroDocumento.trim()
  if (!/^\d{11}$/.test(numero)) fallar('peticion_invalida')
  const base = opciones.base ?? bd()
  await base.collection(COLECCIONES.proveedores).doc(numero).set({
    ruc: numero,
    razonSocial: opciones.razonSocial.trim(),
    tipoDocumento: opciones.tipoDocumento,
  })
}

function interpretar<T>(leer: () => T): T {
  try {
    return leer()
  } catch {
    fallar('propuesta_no_interpretable')
  }
}

async function importarDesdeApi(
  opciones: {
    periodo: string
    autorId: string
    base?: Firestore
    cliente?: ClienteSire
  },
  libro: 'rvie' | 'rce',
): Promise<ResultadoDeImportacion> {
  exigirPeriodo(opciones.periodo)
  const base = opciones.base ?? bd()
  const cliente = opciones.cliente ?? (await clienteConCredenciales(base))
  const periodo = periodoSunat(opciones.periodo)
  const descarga =
    libro === 'rvie'
      ? await cliente.descargarRvie(periodo)
      : await cliente.descargarRce(periodo)
  return aplicarDescarga(opciones, libro, descarga)
}

async function aplicarDescarga(
  opciones: { periodo: string; autorId: string; base?: Firestore },
  libro: 'rvie' | 'rce',
  descarga: DescargaDePropuesta,
): Promise<ResultadoDeImportacion> {
  if (descarga.pendiente) {
    if (libro === 'rvie') {
      return persistirRvie(opciones, [], 'api', descarga.numTicket, true)
    }
    return persistirRce(opciones, [], 'api', descarga.numTicket, true)
  }
  if (libro === 'rvie') {
    const filas = interpretar(() => parsearTextoRvie(descarga.texto))
    return persistirRvie(opciones, filas, 'api', descarga.numTicket, false) // pragma: allowlist secret
  }
  const filas = interpretar(() => parsearTextoRce(descarga.texto))
  return persistirRce(opciones, filas, 'api', descarga.numTicket, false) // pragma: allowlist secret
}

async function persistirRvie(
  opciones: { periodo: string; autorId: string; base?: Firestore },
  filas: readonly FilaRvie[],
  origen: 'api' | 'archivo',
  ticket: string | null,
  pendiente: boolean,
): Promise<ResultadoDeImportacion> {
  const base = opciones.base ?? bd()
  await guardarPropuestaRvie(
    {
      periodo: opciones.periodo,
      origen,
      importadoEn: new Date().toISOString(),
      importadoPor: opciones.autorId,
      filas,
      ticket,
      pendiente,
    },
    base,
  )
  const locales = pendiente
    ? []
    : await comprobantesLocales(opciones.periodo, base)
  const avisos = pendiente
    ? []
    : cruzarRvie({ periodo: opciones.periodo, propuesta: filas, locales })
  return {
    filas: filas.length,
    comprobantes: filas.map((fila) => ({
      serie: fila.serie,
      numero: fila.numero,
    })),
    pendiente,
    ticket,
    avisos,
    rechazadas: [],
  }
}

async function persistirRce(
  opciones: { periodo: string; autorId: string; base?: Firestore },
  filas: readonly FilaRce[],
  origen: 'api' | 'archivo',
  ticket: string | null,
  pendiente: boolean,
): Promise<ResultadoDeImportacion> {
  const base = opciones.base ?? bd()
  await guardarPropuestaRce(
    {
      periodo: opciones.periodo,
      origen,
      importadoEn: new Date().toISOString(),
      importadoPor: opciones.autorId,
      filas,
      ticket,
      pendiente,
    },
    base,
  )
  const proveedores = pendiente ? [] : await proveedoresDe(filas, base)
  const avisos = pendiente
    ? []
    : cruzarRce({ periodo: opciones.periodo, propuesta: filas, proveedores })
  return {
    filas: filas.length,
    comprobantes: filas.map((fila) => ({
      serie: fila.serie,
      numero: fila.numero,
    })),
    pendiente,
    ticket,
    avisos,
    rechazadas: [],
  }
}

async function clienteConCredenciales(base: Firestore): Promise<ClienteSire> {
  const secretos = almacenDeSecretosSol()
  const empresa = await empresaVigente(base)
  return new ClienteSire({
    credenciales: async (): Promise<CredencialesConRuc> => {
      const guardadas = await secretos.leer()
      if (guardadas === null) fallar('credenciales_sire_invalidas')
      return { ...guardadas, ruc: empresa.ruc }
    },
    fetch,
  })
}

async function comprobantesDelPeriodo(
  periodo: string,
  base: Firestore,
): Promise<Comprobante[]> {
  const { desde, hastaExclusivo } = limitesDelMesEnLima(periodo)
  const encontrados: Comprobante[] = []
  let cursor: Timestamp | null = null
  for (let pagina = 0; pagina < 5; pagina++) {
    let consulta = base
      .collection(COLECCIONES.comprobantes)
      .where('emitidoEn', '>=', Timestamp.fromDate(desde))
      .where('emitidoEn', '<', Timestamp.fromDate(hastaExclusivo))
      .orderBy('emitidoEn')
      .limit(500)
    if (cursor !== null) consulta = consulta.startAfter(cursor)
    const snap = await consulta.get()
    if (snap.empty) break
    for (const doc of snap.docs) {
      const datos = doc.data()
      encontrados.push(comprobanteLigero(doc.id, datos))
      const emitido = datos['emitidoEn']
      if (emitido instanceof Timestamp) cursor = emitido
    }
    if (snap.size < 500) break
  }
  return encontrados
}

function comprobanteLigero(
  id: string,
  datos: FirebaseFirestore.DocumentData,
): Comprobante {
  const desglose = datos['desglose']
  const cliente = datos['cliente']
  return {
    id,
    estado: datos['estado'],
    tipoDocumento: datos['tipoDocumento'],
    serie: String(datos['serie'] ?? ''),
    numero: typeof datos['numero'] === 'number' ? datos['numero'] : null,
    cliente:
      typeof cliente === 'object' && cliente !== null
        ? {
            tipoDocumento: String(cliente['tipoDocumento'] ?? ''),
            numeroDocumento: String(cliente['numeroDocumento'] ?? ''),
            denominacion: String(cliente['denominacion'] ?? ''),
            direccion:
              typeof cliente['direccion'] === 'string'
                ? cliente['direccion']
                : null,
            eventual: cliente['eventual'] === true,
          }
        : null,
    lineas: [],
    total: typeof datos['total'] === 'number' ? datos['total'] : 0,
    desglose:
      typeof desglose === 'object' && desglose !== null
        ? {
            baseImponibleCentimos: Number(
              desglose['baseImponibleCentimos'] ?? 0,
            ),
            igvCentimos: Number(desglose['igvCentimos'] ?? 0),
            exoneradoCentimos: Number(desglose['exoneradoCentimos'] ?? 0),
            inafectoCentimos: Number(desglose['inafectoCentimos'] ?? 0),
            icbperCentimos: Number(desglose['icbperCentimos'] ?? 0),
            totalCentimos: Number(desglose['totalCentimos'] ?? 0),
          }
        : null,
    condicionPago: {
      tipo: 'contado',
      fechaVencimiento: null,
      estadoCobro: 'no_aplica',
    },
    medioPago: null,
    vendedorId: String(datos['vendedorId'] ?? ''),
    emitidoEn:
      datos['emitidoEn'] instanceof Timestamp
        ? datos['emitidoEn'].toDate()
        : new Date(0),
    proveedor: null,
    cotizacionId: null,
    capturaId: null,
    contacto: null,
    intentos: [],
    anulacion: null,
    traslado: null,
    comprobanteOrigenId: null,
    guiaAsociadaId: null,
  }
}

async function comprobantesLocales(
  periodo: string,
  base: Firestore,
): Promise<ComprobanteLocal[]> {
  const comprobantes = await comprobantesDelPeriodo(periodo, base)
  const locales: ComprobanteLocal[] = []
  for (const comprobante of comprobantes) {
    if (
      comprobante.tipoDocumento !== 'boleta' &&
      comprobante.tipoDocumento !== 'factura'
    ) {
      continue
    }
    if (
      !ESTADOS_CRUZABLES.has(comprobante.estado) ||
      comprobante.numero === null
    ) {
      continue
    }
    const desglose = comprobante.desglose
    locales.push({
      tipoComprobante: codigoComprobanteSunat(comprobante.tipoDocumento),
      serie: comprobante.serie,
      numero: String(comprobante.numero),
      fecha: diaEnLima(comprobante.emitidoEn),
      documento: comprobante.cliente?.numeroDocumento ?? '',
      baseCentimos: desglose?.baseImponibleCentimos ?? null,
      igvCentimos: desglose?.igvCentimos ?? null,
      totalCentimos: desglose?.totalCentimos ?? comprobante.total,
      anulado: comprobante.estado === 'anulado',
    })
  }
  return locales
}

function aFilaExportable(
  comprobante: Comprobante,
  empresa: EmpresaVigente,
  periodo: string,
): ComprobanteParaRvie {
  if (comprobante.desglose == null || comprobante.numero === null) {
    fallar('propuesta_no_interpretable')
  }
  if (
    comprobante.tipoDocumento !== 'boleta' &&
    comprobante.tipoDocumento !== 'factura'
  ) {
    fallar('propuesta_no_interpretable')
  }
  return {
    rucEmisor: empresa.ruc,
    razonSocialEmisor: empresa.razonSocial,
    periodo: periodoSunat(periodo),
    tipo: comprobante.tipoDocumento,
    serie: comprobante.serie,
    numero: comprobante.numero,
    fechaEmision: fechaSunat(diaEnLima(comprobante.emitidoEn)),
    tipoDocumentoCliente: comprobante.cliente?.tipoDocumento ?? null,
    numeroDocumentoCliente: comprobante.cliente?.numeroDocumento ?? null,
    nombreCliente: comprobante.cliente?.denominacion ?? null,
    eventual: comprobante.cliente?.eventual === true,
    desglose: comprobante.desglose,
    anulado: comprobante.estado === 'anulado',
  }
}

async function proveedoresDe(
  filas: readonly FilaRce[],
  base: Firestore,
): Promise<ProveedorLocal[]> {
  const numeros = [
    ...new Set(
      filas
        .map((fila) => fila.numeroDocumentoProveedor)
        .filter((n) => n !== ''),
    ),
  ]
  const proveedores: ProveedorLocal[] = []
  for (const numero of numeros) {
    const snap = await base
      .collection(COLECCIONES.proveedores)
      .doc(numero)
      .get()
    if (!snap.exists) continue
    const datos = snap.data() ?? {}
    proveedores.push({
      numeroDocumento: numero,
      razonSocial: String(datos['razonSocial'] ?? ''),
      tipoDocumento: String(datos['tipoDocumento'] ?? ''),
    })
  }
  return proveedores
}
