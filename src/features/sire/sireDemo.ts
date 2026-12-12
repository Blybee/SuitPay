/**
 * Modo demo de SIRE: un periodo fijo y un cruce calculado por el motor real.
 *
 * No hay Firebase ni SUNAT. Las propuestas y lo que SuitPay tendría del mismo
 * mes se arman aquí; los avisos salen de `cruzarRvie` y `cruzarRce`. Registrar
 * un proveedor muta solo esta sesión y vuelve a cruzar.
 */

import { SEMILLA_EMPRESA } from '../../domain/empresa/registro.ts'
import { cruzarRce, cruzarRvie } from '../../domain/sire/cruce.ts'
import type {
  AvisoDeCruce,
  ComprobanteLocal,
  ProveedorLocal,
} from '../../domain/sire/cruce.ts'
import { fechaSunat, periodoSunat } from '../../domain/sire/fechas.ts'
import type { FilaRce } from '../../domain/sire/rce.ts'
import {
  lineaRvieDeComprobante,
  nombreArchivoRvie,
} from '../../domain/sire/rvie.ts'
import type { FilaRvie } from '../../domain/sire/rvie.ts'
import { zipDeTexto } from '../../domain/sire/zip-texto.ts'

export const PERIODO_DEMO = '2026-11'
export const CLAVE_SESION_DEMO = 'suitpay:sire:demo'

const PERIODO_SUNAT = periodoSunat(PERIODO_DEMO)
const DIA_SUNAT = /^(0[1-9]|[12]\d|30)\/11\/2026$/
const DIA_ISO = /^2026-11-(0[1-9]|[12]\d|30)$/

export interface AlmacenDeDemo {
  getItem: (clave: string) => string | null
  setItem: (clave: string, valor: string) => void
  removeItem: (clave: string) => void
}

export interface VistaDemoCredenciales {
  readonly configurada: true
  readonly actualizadaEn: string
  readonly ruc: string
  readonly razonSocial: string
  readonly versionEmpresa: number
}

export interface ExportacionDemoRvie {
  readonly nombre: string
  readonly texto: string
  readonly zipBase64: string
  readonly lineas: number
}

export interface AltaDeProveedorDemo {
  readonly numeroDocumento: string
  readonly razonSocial: string
  readonly tipoDocumento: string
}

interface Gravado {
  readonly baseCentimos: number
  readonly igvCentimos: number
  readonly totalCentimos: number
}

interface VentaLocal {
  readonly tipo: 'factura' | 'boleta'
  readonly tipoComprobante: '01' | '03'
  readonly serie: string
  readonly numero: string
  readonly fecha: string
  readonly tipoDocumentoCliente: 'RUC' | 'DNI'
  readonly documento: string
  readonly nombre: string
  readonly montos: Gravado
}

/** Soles enteros: el 18 % cae en céntimos sin redondeo. */
function gravado(baseSoles: number): Gravado {
  if (!Number.isInteger(baseSoles) || baseSoles < 0) {
    throw new Error(`base en soles no entera: ${baseSoles}`)
  }
  const baseCentimos = baseSoles * 100
  const igvCentimos = baseSoles * 18
  return {
    baseCentimos,
    igvCentimos,
    totalCentimos: baseCentimos + igvCentimos,
  }
}

function exigirFechaSunat(fecha: string): string {
  if (!DIA_SUNAT.test(fecha)) {
    throw new Error(`fecha fuera de noviembre 2026: ${fecha}`)
  }
  return fecha
}

function exigirFechaIso(fecha: string): string {
  if (!DIA_ISO.test(fecha)) {
    throw new Error(`fecha fuera de noviembre 2026: ${fecha}`)
  }
  return fecha
}

function filaRvie(opciones: {
  tipo: string
  serie: string
  numero: string
  fecha: string
  tipoDocumento: string
  documento: string
  nombre: string
  montos: Gravado
}): FilaRvie {
  return {
    rucEmisor: SEMILLA_EMPRESA.ruc,
    razonSocialEmisor: SEMILLA_EMPRESA.razonSocial,
    periodo: PERIODO_SUNAT,
    car: '',
    fechaEmision: exigirFechaSunat(opciones.fecha),
    fechaVencimiento: '',
    tipoComprobante: opciones.tipo,
    serie: opciones.serie,
    numero: opciones.numero,
    numeroFinal: '',
    tipoDocumentoCliente: opciones.tipoDocumento,
    numeroDocumentoCliente: opciones.documento,
    nombreCliente: opciones.nombre,
    exportacionCentimos: 0,
    baseCentimos: opciones.montos.baseCentimos,
    descuentoBaseCentimos: 0,
    igvCentimos: opciones.montos.igvCentimos,
    descuentoIgvCentimos: 0,
    exoneradoCentimos: 0,
    inafectoCentimos: 0,
    iscCentimos: 0,
    baseIvapCentimos: 0,
    ivapCentimos: 0,
    icbperCentimos: 0,
    otrosTributosCentimos: 0,
    totalCentimos: opciones.montos.totalCentimos,
    moneda: 'PEN',
    tipoCambio: '',
    estado: null,
  }
}

function filaRce(opciones: {
  serie: string
  numero: string
  fecha: string
  ruc: string
  nombre: string
  montos: Gravado
}): FilaRce {
  return {
    rucEmisor: SEMILLA_EMPRESA.ruc,
    periodo: PERIODO_SUNAT,
    fechaEmision: exigirFechaSunat(opciones.fecha),
    tipoComprobante: '01',
    serie: opciones.serie,
    numero: opciones.numero,
    tipoDocumentoProveedor: '6',
    numeroDocumentoProveedor: opciones.ruc,
    nombreProveedor: opciones.nombre,
    baseCentimos: opciones.montos.baseCentimos,
    igvCentimos: opciones.montos.igvCentimos,
    icbperCentimos: 0,
    totalCentimos: opciones.montos.totalCentimos,
    moneda: 'PEN',
  }
}

const CONDOR = {
  ruc: '20601234565',
  nombre: 'FERRETERIA EL CONDOR S.A.C.',
  montos: gravado(1_500),
} as const

const BOLETA_ROSA = {
  dni: '40125876',
  nombre: 'ROSA HUAMAN QUISPE',
  montos: gravado(80),
} as const

const SAN_JOSE = {
  ruc: '20607890120',
  nombre: 'COMERCIAL SAN JOSE E.I.R.L.',
  montos: gravado(2_400),
} as const

const RIMAC = {
  ruc: '20445566773',
  nombre: 'INVERSIONES DEL RIMAC S.A.C.',
  montos: gravado(640),
} as const

const ANDES = {
  ruc: '20111222330',
  nombre: 'GASFITERIA LOS ANDES S.A.C.',
  montos: gravado(420),
} as const

const PACIFICO = {
  ruc: '20559988775',
  nombre: 'MANTENIMIENTO HIDRAULICO PACIFICO S.A.C.',
  sunat: gravado(2_000),
  local: gravado(1_800),
} as const

const NOTA_CONDOR = gravado(150)

const TUBERIAS = {
  ruc: '20604321094',
  nombre: 'TUBERIAS Y CONEXIONES DEL SUR S.A.C.',
  montos: gravado(5_000),
} as const

const GRIFERIAS = {
  ruc: '20199887760',
  nombre: 'GRIFERIAS IMPORTADAS S.A.C.',
  montos: gravado(960),
} as const

const CERAMICOS = {
  ruc: '20443322117',
  nombre: 'CERAMICOS Y GRIFOS LIMA S.A.C.',
  montos: gravado(720),
} as const

const PROPUESTA_VENTAS: readonly FilaRvie[] = [
  filaRvie({
    tipo: '01',
    serie: 'F001',
    numero: '1042',
    fecha: '03/11/2026',
    tipoDocumento: '6',
    documento: CONDOR.ruc,
    nombre: CONDOR.nombre,
    montos: CONDOR.montos,
  }),
  filaRvie({
    tipo: '03',
    serie: 'B001',
    numero: '220',
    fecha: '05/11/2026',
    tipoDocumento: '1',
    documento: BOLETA_ROSA.dni,
    nombre: BOLETA_ROSA.nombre,
    montos: BOLETA_ROSA.montos,
  }),
  filaRvie({
    tipo: '01',
    serie: 'F001',
    numero: '1100',
    fecha: '12/11/2026',
    tipoDocumento: '6',
    documento: SAN_JOSE.ruc,
    nombre: SAN_JOSE.nombre,
    montos: SAN_JOSE.montos,
  }),
  filaRvie({
    tipo: '01',
    serie: 'F001',
    numero: '1060',
    fecha: '18/11/2026',
    tipoDocumento: '6',
    documento: ANDES.ruc,
    nombre: ANDES.nombre,
    montos: ANDES.montos,
  }),
  filaRvie({
    tipo: '01',
    serie: 'F001',
    numero: '1074',
    fecha: '21/11/2026',
    tipoDocumento: '6',
    documento: PACIFICO.ruc,
    nombre: PACIFICO.nombre,
    montos: PACIFICO.sunat,
  }),
  filaRvie({
    tipo: '07',
    serie: 'FC01',
    numero: '15',
    fecha: '25/11/2026',
    tipoDocumento: '6',
    documento: CONDOR.ruc,
    nombre: CONDOR.nombre,
    montos: NOTA_CONDOR,
  }),
]

const VENTAS_LOCALES: readonly VentaLocal[] = [
  {
    tipo: 'factura',
    tipoComprobante: '01',
    serie: 'F001',
    numero: '1042',
    fecha: exigirFechaIso('2026-11-03'),
    tipoDocumentoCliente: 'RUC',
    documento: CONDOR.ruc,
    nombre: CONDOR.nombre,
    montos: CONDOR.montos,
  },
  {
    tipo: 'boleta',
    tipoComprobante: '03',
    serie: 'B001',
    numero: '220',
    fecha: exigirFechaIso('2026-11-05'),
    tipoDocumentoCliente: 'DNI',
    documento: BOLETA_ROSA.dni,
    nombre: BOLETA_ROSA.nombre,
    montos: BOLETA_ROSA.montos,
  },
  {
    tipo: 'factura',
    tipoComprobante: '01',
    serie: 'F001',
    numero: '1188',
    fecha: exigirFechaIso('2026-11-20'),
    tipoDocumentoCliente: 'RUC',
    documento: RIMAC.ruc,
    nombre: RIMAC.nombre,
    montos: RIMAC.montos,
  },
  {
    tipo: 'factura',
    tipoComprobante: '01',
    serie: 'F001',
    numero: '1060',
    fecha: exigirFechaIso('2026-11-17'),
    tipoDocumentoCliente: 'RUC',
    documento: ANDES.ruc,
    nombre: ANDES.nombre,
    montos: ANDES.montos,
  },
  {
    tipo: 'factura',
    tipoComprobante: '01',
    serie: 'F001',
    numero: '1074',
    fecha: exigirFechaIso('2026-11-21'),
    tipoDocumentoCliente: 'RUC',
    documento: PACIFICO.ruc,
    nombre: PACIFICO.nombre,
    montos: PACIFICO.local,
  },
]

const PROPUESTA_COMPRAS: readonly FilaRce[] = [
  filaRce({
    serie: 'E001',
    numero: '45210',
    fecha: '04/11/2026',
    ruc: TUBERIAS.ruc,
    nombre: TUBERIAS.nombre,
    montos: TUBERIAS.montos,
  }),
  filaRce({
    serie: 'F001',
    numero: '3301',
    fecha: '11/11/2026',
    ruc: GRIFERIAS.ruc,
    nombre: GRIFERIAS.nombre,
    montos: GRIFERIAS.montos,
  }),
  filaRce({
    serie: 'F001',
    numero: '7781',
    fecha: '19/11/2026',
    ruc: CERAMICOS.ruc,
    nombre: CERAMICOS.nombre,
    montos: CERAMICOS.montos,
  }),
]

const PROVEEDORES_INICIALES: readonly ProveedorLocal[] = [
  {
    numeroDocumento: TUBERIAS.ruc,
    razonSocial: TUBERIAS.nombre,
    tipoDocumento: '6',
  },
  {
    numeroDocumento: GRIFERIAS.ruc,
    razonSocial: GRIFERIAS.nombre,
    tipoDocumento: '6',
  },
]

const LOCALES_CRUCE: readonly ComprobanteLocal[] = VENTAS_LOCALES.map(
  (venta) => ({
    tipoComprobante: venta.tipoComprobante,
    serie: venta.serie,
    numero: venta.numero,
    fecha: venta.fecha,
    documento: venta.documento,
    baseCentimos: venta.montos.baseCentimos,
    igvCentimos: venta.montos.igvCentimos,
    totalCentimos: venta.montos.totalCentimos,
    anulado: false, // pragma: allowlist secret
  }),
)

const CREDENCIALES: VistaDemoCredenciales = {
  configurada: true,
  actualizadaEn: '2026-11-02T15:00:00.000Z',
  ruc: SEMILLA_EMPRESA.ruc,
  razonSocial: SEMILLA_EMPRESA.razonSocial,
  versionEmpresa: 1,
}

export const IMPORTADO_EN_DEMO = '2026-11-30T15:04:00.000Z'

function valorDemo(consulta: string): '1' | '0' | null {
  const texto = consulta.startsWith('?') ? consulta.slice(1) : consulta
  const valor = new URLSearchParams(texto).get('demo')
  if (valor === '1') return '1'
  if (valor === '0') return '0'
  return null
}

/**
 * `?demo=1` enciende y persiste. Sin query, manda lo guardado.
 * `?demo=0` apaga y borra la clave. Otro valor no enciende ni borra.
 */
export function resolverModoDemo(
  consulta: string,
  almacen: AlmacenDeDemo,
): boolean {
  const valor = valorDemo(consulta)
  if (valor === '1') {
    almacen.setItem(CLAVE_SESION_DEMO, '1')
    return true
  }
  if (valor === '0') {
    almacen.removeItem(CLAVE_SESION_DEMO)
    return false // pragma: allowlist secret
  }
  return almacen.getItem(CLAVE_SESION_DEMO) === '1'
}

export function demoDeBusqueda(
  search: Record<string, unknown>,
): '1' | '0' | null {
  const crudo = search['demo']
  const valor = Array.isArray(crudo) ? crudo[0] : crudo
  if (valor === '1' || valor === 1) return '1'
  if (valor === '0' || valor === 0) return '0'
  return null
}

function base64De(bytes: Uint8Array): string {
  let texto = ''
  const bloque = 0x8000
  for (let inicio = 0; inicio < bytes.length; inicio += bloque) {
    const trozo = bytes.subarray(inicio, inicio + bloque)
    texto += String.fromCharCode(...trozo)
  }
  return btoa(texto)
}

function exportarLocales(): ExportacionDemoRvie {
  const lineas = VENTAS_LOCALES.map((venta) =>
    lineaRvieDeComprobante({
      rucEmisor: SEMILLA_EMPRESA.ruc,
      razonSocialEmisor: SEMILLA_EMPRESA.razonSocial,
      periodo: PERIODO_SUNAT,
      tipo: venta.tipo,
      serie: venta.serie,
      numero: Number(venta.numero),
      fechaEmision: fechaSunat(venta.fecha),
      tipoDocumentoCliente: venta.tipoDocumentoCliente,
      numeroDocumentoCliente: venta.documento,
      nombreCliente: venta.nombre,
      eventual: false, // pragma: allowlist secret
      desglose: {
        baseImponibleCentimos: venta.montos.baseCentimos,
        igvCentimos: venta.montos.igvCentimos,
        exoneradoCentimos: 0,
        inafectoCentimos: 0,
        icbperCentimos: 0,
        totalCentimos: venta.montos.totalCentimos,
      },
      anulado: false, // pragma: allowlist secret
    }),
  )
  const nombre = nombreArchivoRvie(SEMILLA_EMPRESA.ruc, PERIODO_SUNAT)
  const texto = `${lineas.join('\r\n')}\r\n`
  return {
    nombre,
    texto,
    zipBase64: base64De(zipDeTexto(nombre, texto)),
    lineas: lineas.length,
  }
}

export interface SesionDemo {
  readonly periodo: typeof PERIODO_DEMO
  propuestaVentas: () => readonly FilaRvie[]
  propuestaCompras: () => readonly FilaRce[]
  avisosVentas: () => readonly AvisoDeCruce[]
  avisosCompras: () => readonly AvisoDeCruce[]
  avisos: () => readonly AvisoDeCruce[]
  credenciales: () => VistaDemoCredenciales
  registrarProveedor: (datos: AltaDeProveedorDemo) => void
  exportarRvie: () => ExportacionDemoRvie
}

export function crearSesionDemo(): SesionDemo {
  const proveedores: ProveedorLocal[] = PROVEEDORES_INICIALES.map(
    (proveedor) => ({ ...proveedor }),
  )
  return {
    periodo: PERIODO_DEMO,
    propuestaVentas: () => PROPUESTA_VENTAS,
    propuestaCompras: () => PROPUESTA_COMPRAS,
    avisosVentas: () =>
      cruzarRvie({
        periodo: PERIODO_DEMO,
        propuesta: PROPUESTA_VENTAS,
        locales: LOCALES_CRUCE,
      }),
    avisosCompras: () =>
      cruzarRce({
        periodo: PERIODO_DEMO,
        propuesta: PROPUESTA_COMPRAS,
        proveedores,
      }),
    avisos() {
      return [...this.avisosVentas(), ...this.avisosCompras()]
    },
    credenciales: () => CREDENCIALES,
    registrarProveedor(datos) {
      const numero = datos.numeroDocumento.trim()
      const siguiente: ProveedorLocal = {
        numeroDocumento: numero,
        razonSocial: datos.razonSocial.trim(),
        tipoDocumento: datos.tipoDocumento,
      }
      const indice = proveedores.findIndex(
        (proveedor) => proveedor.numeroDocumento === numero,
      )
      if (indice >= 0) proveedores[indice] = siguiente
      else proveedores.push(siguiente)
    },
    exportarRvie: exportarLocales,
  }
}

let sesionActiva: SesionDemo | null = null

export function sesionDemoSire(): SesionDemo {
  sesionActiva ??= crearSesionDemo()
  return sesionActiva
}

export function reiniciarSesionDemo(): void {
  sesionActiva = null
}
