import type { ItemDeTexto, PaginaDeTexto } from '../padron/tipos.ts'
import { mesesDe, totalesDe } from './documento.ts'
import {
  centimosDeMontoImpreso,
  diferenciasDeMontos,
  montosCero,
  sumarMontos,
} from './montos.ts'
import type {
  ComprobanteHistorico,
  InformeDeVentasHistoricas,
  LocalHistorico,
  MontosHistoricos,
  TotalesHistoricos,
} from './tipos.ts'

const TOLERANCIA_LINEA = 2.5
const HUECO_FRAGMENTO = 20
const DISTANCIA_COLUMNA = 48
/**
 * El encabezado real ocupa tres líneas a unos 8 pt. No se sube
 * `TOLERANCIA_LINEA`: cada etiqueta conserva su y y su x, y solo se agrupan
 * las líneas seguidas que son etiquetas.
 */
const ALCANCE_ENCABEZADO = 12

type ClaseTexto = 'fecha' | 'tipo' | 'comprobante' | 'cliente'
type ClaseMonto = 'valor' | 'igv' | 'total'

interface AnclaTexto {
  clase: ClaseTexto
  x: number
}

interface AnclaMonto {
  readonly clase: ClaseMonto
  readonly moneda: 'nacional' | 'extranjera'
  readonly derecha: number
}

interface Anclas {
  readonly textos: readonly AnclaTexto[]
  readonly montos: readonly AnclaMonto[]
}

interface Item extends ItemDeTexto {
  readonly ancho: number
}

interface Linea {
  readonly y: number
  readonly items: readonly Item[]
}

interface FilaAbierta {
  fecha: string
  tipo: string
  serie: string
  numero: string
  cliente: string
  montos: MontosHistoricos
}

const ESPACIOS = /[\s\u00a0\u202f\u2007\u2009]+/g

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(ESPACIOS, ' ')
    .trim()
}

function derechaDe(item: Item): number {
  return item.x + item.ancho
}

function lineasDe(items: readonly ItemDeTexto[]): Linea[] {
  const ordenados = [...items].sort((a, b) => b.y - a.y || a.x - b.x)
  const lineas: { y: number; items: Item[] }[] = []
  for (const item of ordenados) {
    const pieza: Item = { ...item, ancho: item.ancho ?? 0 }
    const ultima = lineas.at(-1)
    if (
      ultima !== undefined &&
      Math.abs(ultima.y - item.y) <= TOLERANCIA_LINEA
    ) {
      ultima.items.push(pieza)
    } else {
      lineas.push({ y: item.y, items: [pieza] })
    }
  }
  for (const linea of lineas) {
    linea.items.sort((a, b) => a.x - b.x)
  }
  return lineas.map((linea) => ({
    y: linea.y,
    items: fusionarFragmentos(linea.items),
  }))
}

function esFragmentoNumerico(texto: string): boolean {
  const limpio = texto.replace(ESPACIOS, '')
  return /^-?\d+(\.\d{2})?$/.test(limpio) || limpio === '-'
}

function pegarFragmento(
  previo: string,
  hueco: number,
  siguiente: string,
): string {
  const espacio = hueco > 1.2 ? ' ' : ''
  return `${previo}${espacio}${siguiente}`
}

function fusionarFragmentos(items: readonly Item[]): Item[] {
  const salida: Item[] = []
  let actual: Item | null = null
  for (const item of items) {
    if (actual === null) {
      actual = item
      continue
    }
    const hueco = item.x - derechaDe(actual)
    if (
      hueco >= -4 &&
      hueco <= HUECO_FRAGMENTO &&
      esFragmentoNumerico(actual.str) &&
      esFragmentoNumerico(item.str)
    ) {
      const unido = pegarFragmento(actual.str, hueco, item.str)
      const fin = derechaDe(item)
      actual = { str: unido, x: actual.x, y: actual.y, ancho: fin - actual.x }
      continue
    }
    salida.push(actual)
    actual = item
  }
  if (actual !== null) salida.push(actual)
  return salida
}

function textoDe(linea: Linea): string {
  return normalizar(linea.items.map((item) => item.str).join(' '))
}

function claseEncabezado(texto: string): ClaseTexto | ClaseMonto | null {
  const plano = normalizar(texto)
  if (plano === 'FECHA') return 'fecha'
  if (
    plano === 'T/D' ||
    plano === 'TD' ||
    plano === 'T.D.' ||
    plano === 'T.D'
  ) {
    return 'tipo'
  }
  if (
    plano === 'COMPROBANTE' ||
    plano === 'COMPROB.' ||
    plano === 'COMPROB' ||
    plano === 'NRO COMPROBANTE' ||
    plano === 'PAGO'
  ) {
    return 'comprobante'
  }
  if (plano === 'CLIENTE' || plano === 'RAZON SOCIAL' || plano === 'NOMBRE') {
    return 'cliente'
  }
  if (plano === 'VALOR' || plano.startsWith('VALOR ')) return 'valor'
  if (/^I\.?G\.?V\.?$/.test(plano)) return 'igv'
  if (plano === 'TOTAL') return 'total'
  return null
}

function anclasDe(linea: Linea): Anclas | null {
  const textos: AnclaTexto[] = []
  const crudos: { clase: ClaseMonto; derecha: number }[] = []
  for (const item of linea.items) {
    const clase = claseEncabezado(item.str)
    if (clase === null) continue
    if (
      clase === 'fecha' ||
      clase === 'tipo' ||
      clase === 'comprobante' ||
      clase === 'cliente'
    ) {
      const previa = textos.find((ancla) => ancla.clase === clase)
      if (previa === undefined) textos.push({ clase, x: item.x })
      else if (item.x < previa.x) previa.x = item.x
      continue
    }
    crudos.push({ clase, derecha: derechaDe(item) })
  }
  if (!textos.some((ancla) => ancla.clase === 'fecha')) return null
  if (crudos.length < 3) return null
  crudos.sort((a, b) => a.derecha - b.derecha)
  const montos: AnclaMonto[] = crudos.map((crudo, indice) => ({
    clase: crudo.clase,
    moneda: indice < 3 ? 'nacional' : 'extranjera',
    derecha: crudo.derecha,
  }))
  return { textos, montos }
}

function lineaDeEtiquetas(linea: Linea): boolean {
  return linea.items.some((item) => claseEncabezado(item.str) !== null)
}

/**
 * Une el bloque de encabezado (varias líneas cercanas) y toma la x de cada
 * etiqueta en la línea donde está impresa.
 */
function bloqueDeEncabezado(
  lineas: readonly Linea[],
  indice: number,
): { anclas: Anclas; fin: number } | null {
  const origen = lineas[indice]
  if (origen === undefined || !lineaDeEtiquetas(origen)) return null
  const tomadas: Linea[] = [origen]
  let fin = indice
  for (let cursor = indice + 1; cursor < lineas.length; cursor += 1) {
    const candidata = lineas[cursor]
    const previa = tomadas.at(-1)
    if (candidata === undefined || previa === undefined) break
    const salto = previa.y - candidata.y
    if (salto <= 0 || salto > ALCANCE_ENCABEZADO) break
    if (!lineaDeEtiquetas(candidata)) break
    if (candidata.items.some((item) => fechaIso(item.str) !== null)) break
    tomadas.push(candidata)
    fin = cursor
  }
  const anclas = anclasDe({
    y: origen.y,
    items: tomadas.flatMap((linea) => linea.items),
  })
  if (anclas === null) return null
  return { anclas, fin }
}

function anclaTexto(anclas: Anclas, clase: ClaseTexto): AnclaTexto | undefined {
  return anclas.textos.find((ancla) => ancla.clase === clase)
}

function localDelArchivo(
  paginas: readonly PaginaDeTexto[],
): LocalHistorico | null {
  let paruro = false // pragma: allowlist secret
  let lampa = false // pragma: allowlist secret
  for (const pagina of paginas) {
    for (const linea of lineasDe(pagina.items)) {
      const texto = textoDe(linea)
      if (
        texto.includes('VENTAS TOTAL') ||
        texto.includes('NOTA DE VENTA PARURO')
      ) {
        paruro = true
      }
      if (texto.includes('NOTA DE VENTA LAMPA')) lampa = true
    }
  }
  if (paruro && !lampa) return 'paruro'
  if (lampa && !paruro) return 'lampa'
  return null
}

function localDeSerie(serie: string): LocalHistorico | null {
  const limpia = serie.replace(ESPACIOS, '').toUpperCase()
  const coincidencia = /^[A-Z]?(\d{3})$/.exec(limpia)
  if (coincidencia === null) return null
  const codigo = coincidencia[1]
  if (codigo === '001' || codigo === '002') return 'lampa'
  if (codigo === '003' || codigo === '004' || codigo === '005') return 'paruro'
  return null
}

function localDeTipo(tipo: string): LocalHistorico | null {
  const plano = normalizar(tipo)
  if (plano === 'NVL') return 'lampa'
  if (plano === 'NVP') return 'paruro'
  return null
}

export function localDeFila(
  tipo: string,
  serie: string,
  archivo: LocalHistorico | null,
): LocalHistorico | null {
  return localDeSerie(serie) ?? localDeTipo(tipo) ?? archivo
}

export function partirComprobante(texto: string): {
  serie: string
  numero: string
} {
  const limpio = texto.replace(ESPACIOS, ' ').trim()
  const coincidencia = /^(.*?)\s*-\s*(\d+)$/.exec(limpio)
  if (coincidencia !== null) {
    return {
      serie: (coincidencia[1] ?? '').trim(),
      numero: coincidencia[2] ?? '',
    }
  }
  return { serie: limpio, numero: '' }
}

function fechaIso(texto: string): string | null {
  const coincidencia = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto.trim())
  if (coincidencia === null) return null
  return `${coincidencia[3]}-${coincidencia[2]}-${coincidencia[1]}`
}

function itemMasCercano(items: readonly Item[], x: number): Item | undefined {
  let mejor: Item | undefined
  let distancia = Infinity
  for (const item of items) {
    const actual = Math.abs(item.x - x)
    if (actual < distancia) {
      distancia = actual
      mejor = item
    }
  }
  return mejor
}

function pareceTipo(texto: string): boolean {
  const plano = normalizar(texto)
  return (
    /^[A-Z0-9][A-Z0-9/.]*\*?$/.test(plano) &&
    plano.length <= 8 &&
    !plano.includes('-')
  )
}

function montosDeLinea(linea: Linea, anclas: Anclas): MontosHistoricos {
  const nacional: { valor: number; igv: number; total: number } = {
    valor: 0,
    igv: 0,
    total: 0,
  }
  const extranjera: { valor: number; igv: number; total: number } = {
    valor: 0,
    igv: 0,
    total: 0,
  }
  for (const item of linea.items) {
    const centimos = centimosDeMontoImpreso(item.str)
    if (centimos === null) continue
    let mejor: AnclaMonto | null = null
    let distancia = Infinity
    const borde = derechaDe(item)
    for (const ancla of anclas.montos) {
      const actual = Math.abs(borde - ancla.derecha)
      if (actual < distancia) {
        distancia = actual
        mejor = ancla
      }
    }
    if (mejor === null || distancia > DISTANCIA_COLUMNA) continue
    const destino = mejor.moneda === 'nacional' ? nacional : extranjera
    destino[mejor.clase] = centimos
  }
  return { nacional, extranjera }
}

function esTotalGeneral(texto: string): boolean {
  return texto.startsWith('TOTAL GENERAL')
}

function tipoDeTotal(texto: string): string | null {
  const coincidencia = /^TOTAL TIPO DE DOCUMENTO\s+(\S+)/.exec(texto)
  return coincidencia?.[1] ?? null
}

function tipoDeSeccion(texto: string): string | null {
  if (texto.startsWith('TOTAL ')) return null
  const coincidencia = /^TIPO DE DOCUMENTO\s+(\S+)/.exec(texto)
  return coincidencia?.[1] ?? null
}

function esContinuacionIgnorada(texto: string): boolean {
  return (
    texto.length === 0 ||
    texto.startsWith('TOTAL') ||
    texto.startsWith('TIPO DE DOCUMENTO') ||
    texto.startsWith('RESUMEN') ||
    texto.startsWith('VENTAS TOTAL') ||
    texto.startsWith('NOTA DE VENTA') ||
    texto.startsWith('MONEDA EXTRANJERA') ||
    texto.startsWith('EN MONEDA EXTRANJERA') ||
    texto.startsWith('MONEDA NACIONAL') ||
    texto.startsWith('PAGINA') ||
    texto.startsWith('PAG.') ||
    /\bJR\./.test(texto)
  )
}

function textoCliente(linea: Linea, anclas: Anclas): string {
  const cliente = anclaTexto(anclas, 'cliente')
  const primeroMonto = anclas.montos[0]
  if (cliente === undefined) return ''
  const limite =
    primeroMonto === undefined ? Infinity : primeroMonto.derecha - 40
  const piezas = linea.items.filter((item) => {
    if (fechaIso(item.str) !== null) return false // pragma: allowlist secret
    if (centimosDeMontoImpreso(item.str) !== null) return false // pragma: allowlist secret
    return item.x >= cliente.x - 12 && item.x < limite
  })
  return piezas
    .map((item) => item.str.trim())
    .filter((pieza) => pieza.length > 0)
    .join(' ')
    .replace(ESPACIOS, ' ')
    .trim()
}

function leerFila(
  linea: Linea,
  anclas: Anclas,
  tipoSeccion: string,
): FilaAbierta | null {
  const fechaAncla = anclaTexto(anclas, 'fecha')
  const tipoAncla = anclaTexto(anclas, 'tipo')
  const comprobanteAncla = anclaTexto(anclas, 'comprobante')
  const clienteAncla = anclaTexto(anclas, 'cliente')
  if (fechaAncla === undefined) return null
  const fechaItem = itemMasCercano(linea.items, fechaAncla.x)
  const fecha = fechaItem === undefined ? null : fechaIso(fechaItem.str)
  if (fecha === null) return null
  const tipoItem =
    tipoAncla === undefined
      ? undefined
      : itemMasCercano(linea.items, tipoAncla.x)
  const tipo =
    tipoItem !== undefined && pareceTipo(tipoItem.str)
      ? normalizar(tipoItem.str)
      : tipoSeccion
  const comprobanteItem =
    comprobanteAncla === undefined
      ? undefined
      : linea.items.filter((item) => {
          if (clienteAncla !== undefined && item.x >= clienteAncla.x - 8)
            return false // pragma: allowlist secret
          if (tipoAncla !== undefined && Math.abs(item.x - tipoAncla.x) < 8) {
            return false // pragma: allowlist secret
          }
          if (fechaIso(item.str) !== null) return false // pragma: allowlist secret
          return Math.abs(item.x - comprobanteAncla.x) < 80
        })
  const comprobante = partirComprobante(
    (comprobanteItem ?? []).map((item) => item.str).join(' '),
  )
  return {
    fecha,
    tipo,
    serie: comprobante.serie,
    numero: comprobante.numero,
    cliente: textoCliente(linea, anclas),
    montos: montosDeLinea(linea, anclas),
  }
}

function cerrar(
  abierta: FilaAbierta,
  archivo: LocalHistorico | null,
): { comprobante: ComprobanteHistorico | null; sinLocal: boolean } {
  const local = localDeFila(abierta.tipo, abierta.serie, archivo)
  if (local === null) return { comprobante: null, sinLocal: true }
  const cliente = abierta.cliente.replace(ESPACIOS, ' ').trim()
  return {
    sinLocal: false, // pragma: allowlist secret
    comprobante: {
      fecha: abierta.fecha,
      local,
      tipo: abierta.tipo,
      serie: abierta.serie,
      numero: abierta.numero,
      cliente,
      estado: normalizar(cliente) === 'ANULADO' ? 'anulado' : 'emitido',
      montos: abierta.montos,
    },
  }
}

export function interpretarVentasHistoricas(
  paginas: readonly PaginaDeTexto[],
): InformeDeVentasHistoricas {
  const archivo = localDelArchivo(paginas)
  const comprobantes: ComprobanteHistorico[] = []
  const impresos: { tipo: string; montos: MontosHistoricos }[] = []
  let generalImpreso: MontosHistoricos | null = null
  let abierta: FilaAbierta | null = null
  let tipoSeccion = ''
  let sinLocal = 0
  let conColumnas = false // pragma: allowlist secret

  const soltar = () => {
    if (abierta === null) return
    const cerrado = cerrar(abierta, archivo)
    abierta = null
    if (cerrado.sinLocal) sinLocal += 1
    if (cerrado.comprobante !== null) comprobantes.push(cerrado.comprobante)
  }

  for (const pagina of paginas) {
    const lineas = lineasDe(pagina.items)
    let anclas: Anclas | null = null
    let indice = 0
    while (indice < lineas.length) {
      const linea = lineas[indice]
      if (linea === undefined) break
      const bloque = bloqueDeEncabezado(lineas, indice)
      if (bloque !== null) {
        anclas = bloque.anclas
        conColumnas = true
        indice = bloque.fin + 1
        continue
      }
      indice += 1
      if (anclas === null) continue
      const texto = textoDe(linea)
      if (esTotalGeneral(texto)) {
        soltar()
        generalImpreso = montosDeLinea(linea, anclas)
        continue
      }
      const tipoTotal = tipoDeTotal(texto)
      if (tipoTotal !== null) {
        soltar()
        impresos.push({ tipo: tipoTotal, montos: montosDeLinea(linea, anclas) })
        continue
      }
      const seccion = tipoDeSeccion(texto)
      if (seccion !== null) {
        tipoSeccion = seccion
        continue
      }
      const fila = leerFila(linea, anclas, tipoSeccion)
      if (fila !== null) {
        soltar()
        abierta = fila
        continue
      }
      if (abierta === null || esContinuacionIgnorada(texto)) continue
      const resto = textoCliente(linea, anclas)
      if (resto.length === 0) continue
      abierta.cliente = `${abierta.cliente} ${resto}`.trim()
    }
  }
  soltar()

  if (!conColumnas) {
    throw new Error('pdf_sin_columnas')
  }

  const calculado = totalesDe(comprobantes)
  const impreso: TotalesHistoricos = {
    general: generalImpreso ?? montosCero(),
    porTipo: impresos,
  }
  const meses = mesesDe(comprobantes)
  const sumaMeses = sumarMontos(meses.map((mes) => mes.totales.general))
  const diferencias = [
    ...diferenciasDeMontos(
      'general',
      undefined,
      impreso.general,
      calculado.general,
    ),
    ...diferenciasDeMontos('meses', undefined, impreso.general, sumaMeses),
  ]
  const tiposVistos = new Set<string>()
  for (const renglon of impreso.porTipo) tiposVistos.add(renglon.tipo)
  for (const renglon of calculado.porTipo) tiposVistos.add(renglon.tipo)
  for (const tipo of tiposVistos) {
    const izquierda =
      impreso.porTipo.find((renglon) => renglon.tipo === tipo)?.montos ??
      montosCero()
    const derecha =
      calculado.porTipo.find((renglon) => renglon.tipo === tipo)?.montos ??
      montosCero()
    diferencias.push(...diferenciasDeMontos('tipo', tipo, izquierda, derecha))
  }

  return {
    comprobantes,
    impreso,
    calculado,
    meses,
    sumaMeses,
    diferencias,
    filasSinLocal: sinLocal,
    localDelArchivo: archivo,
    cuadra:
      diferencias.length === 0 && sinLocal === 0 && generalImpreso !== null,
  }
}
