import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { extraerPaginas } from '../src/domain/padron/extraer-pdf.ts'
import {
  bytesDeDocumento,
  documentoDeMes,
} from '../src/domain/ventas-historicas/documento.ts'
import {
  leerCampo,
  montosCero,
} from '../src/domain/ventas-historicas/montos.ts'
import { interpretarVentasHistoricas } from '../src/domain/ventas-historicas/parsear.ts'
import type {
  CampoDeMonto,
  InformeDeVentasHistoricas,
  MontosHistoricos,
} from '../src/domain/ventas-historicas/tipos.ts'

/**
 * Compara un PDF, o una carpeta de PDF, contra los totales impresos.
 *
 * Un archivo:
 *   node --experimental-strip-types scripts/comparar-ventas-historicas.ts <pdf>
 *
 * Una carpeta y un JSON de totales esperados, en céntimos:
 *   node --experimental-strip-types scripts/comparar-ventas-historicas.ts <carpeta> <totales.json>
 *
 * El JSON usa el nombre del archivo como clave:
 *   { "lampa-2024.pdf": { "local": "lampa", "general": { "nacional": { "valor": 0, "igv": 0, "total": 0 }, "extranjera": { ... } }, "porTipo": { "F/V01": { ... } } } }
 */

const CAMPOS: readonly CampoDeMonto[] = [
  'nacional.valor',
  'nacional.igv',
  'nacional.total',
  'extranjera.valor',
  'extranjera.igv',
  'extranjera.total',
]

function soles(centimos: number): string {
  const signo = centimos < 0 ? '-' : ''
  const absoluto = Math.abs(centimos)
  const enteros = Math.trunc(absoluto / 100)
  const fraccion = String(absoluto % 100).padStart(2, '0')
  return `${signo}${enteros}.${fraccion}`
}

function fila(
  etiqueta: string,
  impreso: MontosHistoricos,
  calculado: MontosHistoricos,
): string {
  const celdas = CAMPOS.map((campo) => {
    const izquierda = leerCampo(impreso, campo)
    const derecha = leerCampo(calculado, campo)
    const delta = derecha - izquierda
    return `${campo} impreso=${soles(izquierda)} calculado=${soles(derecha)} dif=${soles(delta)}`
  })
  return `${etiqueta}\n  ${celdas.join('\n  ')}`
}

function informeTexto(
  ruta: string,
  informe: InformeDeVentasHistoricas,
): string[] {
  const lineas: string[] = []
  lineas.push(`PDF: ${ruta}`)
  lineas.push(`Filas: ${informe.comprobantes.length}`)
  lineas.push(`Sin local: ${informe.filasSinLocal}`)
  lineas.push(`Local del archivo: ${informe.localDelArchivo ?? 'no detectado'}`)
  lineas.push(`Cuadra: ${informe.cuadra ? 'sí' : 'no'}`)
  lineas.push('')

  const tipos = new Set<string>()
  for (const renglon of informe.impreso.porTipo) tipos.add(renglon.tipo)
  for (const renglon of informe.calculado.porTipo) tipos.add(renglon.tipo)
  for (const tipo of tipos) {
    const impreso = informe.impreso.porTipo.find(
      (renglon) => renglon.tipo === tipo,
    )?.montos
    const calculado = informe.calculado.porTipo.find(
      (renglon) => renglon.tipo === tipo,
    )?.montos
    if (impreso === undefined || calculado === undefined) {
      lineas.push(
        `${tipo}: falta en ${impreso === undefined ? 'impreso' : 'calculado'}`,
      )
      continue
    }
    lineas.push(fila(tipo, impreso, calculado))
  }
  lineas.push(
    fila('TOTAL GENERAL', informe.impreso.general, informe.calculado.general),
  )
  lineas.push(fila('SUMA DE MESES', informe.impreso.general, informe.sumaMeses))
  lineas.push('')

  let mayor = 0
  let idMayor = ''
  for (const mes of informe.meses) {
    const peso = bytesDeDocumento(documentoDeMes(mes))
    lineas.push(
      `Mes ${mes.id}: ${mes.comprobantes.length} filas, ${peso} bytes, total nacional ${soles(mes.totales.general.nacional.total)}`,
    )
    if (peso > mayor) {
      mayor = peso
      idMayor = mes.id
    }
  }
  lineas.push(`Mes más grande: ${idMayor || 'ninguno'} ${mayor} bytes`)
  lineas.push(`Diferencias: ${informe.diferencias.length}`)
  for (const diferencia of informe.diferencias) {
    lineas.push(
      `  ${diferencia.ambito} ${diferencia.tipo ?? ''} ${diferencia.campo} impreso=${diferencia.impreso} calculado=${diferencia.calculado}`,
    )
  }
  return lineas
}

interface CeldaEsperada {
  readonly valor: number
  readonly igv: number
  readonly total: number
}

interface MontosEsperados {
  readonly nacional: CeldaEsperada
  readonly extranjera: CeldaEsperada
}

interface EsperadoDeArchivo {
  readonly local: 'lampa' | 'paruro'
  readonly general: MontosEsperados
  readonly porTipo: Readonly<Record<string, MontosEsperados>>
}

function esCelda(valor: unknown): valor is CeldaEsperada {
  if (typeof valor !== 'object' || valor === null) return false // pragma: allowlist secret
  const celda = valor as Record<string, unknown>
  return (
    Number.isInteger(celda.valor) &&
    Number.isInteger(celda.igv) &&
    Number.isInteger(celda.total)
  )
}

function esMontos(valor: unknown): valor is MontosEsperados {
  if (typeof valor !== 'object' || valor === null) return false // pragma: allowlist secret
  const montos = valor as Record<string, unknown>
  return esCelda(montos.nacional) && esCelda(montos.extranjera)
}

function esperadoDe(valor: unknown): EsperadoDeArchivo | null {
  if (typeof valor !== 'object' || valor === null) return null
  const crudo = valor as Record<string, unknown>
  if (crudo.local !== 'lampa' && crudo.local !== 'paruro') return null
  if (!esMontos(crudo.general)) return null
  if (typeof crudo.porTipo !== 'object' || crudo.porTipo === null) return null
  const porTipo: Record<string, MontosEsperados> = {}
  for (const [tipo, montos] of Object.entries(crudo.porTipo)) {
    if (!esMontos(montos)) return null
    porTipo[tipo] = montos
  }
  return { local: crudo.local, general: crudo.general, porTipo }
}

function montosDe(celda: CeldaEsperada, otra: CeldaEsperada): MontosHistoricos {
  return { nacional: { ...celda }, extranjera: { ...otra } }
}

function compararMontos(
  etiqueta: string,
  esperado: MontosEsperados,
  obtenido: MontosHistoricos,
  salida: string[],
): { comparadas: number; diferencias: number } {
  const referencia = montosDe(esperado.nacional, esperado.extranjera)
  let diferencias = 0
  for (const campo of CAMPOS) {
    const izquierda = leerCampo(referencia, campo)
    const derecha = leerCampo(obtenido, campo)
    const delta = derecha - izquierda
    if (delta !== 0) diferencias += 1
    salida.push(
      `  ${etiqueta} ${campo} esperado=${soles(izquierda)} obtenido=${soles(derecha)} dif=${soles(delta)}`,
    )
  }
  return { comparadas: CAMPOS.length, diferencias }
}

function contraEsperado(
  nombre: string,
  informe: InformeDeVentasHistoricas,
  esperado: EsperadoDeArchivo,
): { texto: string[]; comparadas: number; diferencias: number } {
  const texto: string[] = [`Esperado: ${nombre}`]
  let comparadas = 0
  let diferencias = 0
  comparadas += 1
  if (informe.localDelArchivo !== esperado.local) {
    diferencias += 1
    texto.push(
      `  local esperado=${esperado.local} obtenido=${informe.localDelArchivo ?? 'no detectado'}`,
    )
  } else {
    texto.push(
      `  local esperado=${esperado.local} obtenido=${informe.localDelArchivo}`,
    )
  }

  const generales: readonly [string, MontosHistoricos][] = [
    ['TOTAL GENERAL impreso', informe.impreso.general],
    ['TOTAL GENERAL calculado', informe.calculado.general],
    ['SUMA DE MESES', informe.sumaMeses],
  ]
  for (const [etiqueta, montos] of generales) {
    const resultado = compararMontos(etiqueta, esperado.general, montos, texto)
    comparadas += resultado.comparadas
    diferencias += resultado.diferencias
  }

  const tipos = new Set([
    ...Object.keys(esperado.porTipo),
    ...informe.impreso.porTipo.map((renglon) => renglon.tipo),
    ...informe.calculado.porTipo.map((renglon) => renglon.tipo),
  ])
  for (const tipo of tipos) {
    const referencia = esperado.porTipo[tipo]
    const impreso =
      informe.impreso.porTipo.find((renglon) => renglon.tipo === tipo)
        ?.montos ?? montosCero()
    const calculado =
      informe.calculado.porTipo.find((renglon) => renglon.tipo === tipo)
        ?.montos ?? montosCero()
    if (referencia === undefined) {
      diferencias += 1
      texto.push(`  ${tipo}: está en el PDF y no en los totales esperados`)
      continue
    }
    for (const [etiqueta, montos] of [
      [`${tipo} impreso`, impreso],
      [`${tipo} calculado`, calculado],
    ] as const) {
      const resultado = compararMontos(etiqueta, referencia, montos, texto)
      comparadas += resultado.comparadas
      diferencias += resultado.diferencias
    }
  }
  texto.push(`Celdas de este PDF: ${comparadas}. Diferencias: ${diferencias}.`)
  return { texto, comparadas, diferencias }
}

async function leerInforme(ruta: string): Promise<InformeDeVentasHistoricas> {
  const bytes = new Uint8Array(readFileSync(ruta))
  const paginas = await extraerPaginas(bytes)
  return interpretarVentasHistoricas(paginas)
}

function uso(): never {
  console.error(
    'Uso: node --experimental-strip-types scripts/comparar-ventas-historicas.ts <pdf>',
  )
  console.error(
    '     node --experimental-strip-types scripts/comparar-ventas-historicas.ts <carpeta> <totales.json>',
  )
  process.exit(2)
}

const ruta = process.argv[2]
if (ruta === undefined || ruta.length === 0) uso()

const info = statSync(ruta)
if (info.isDirectory()) {
  const totalesRuta = process.argv[3]
  if (totalesRuta === undefined) uso()
  const crudoJson: unknown = JSON.parse(readFileSync(totalesRuta, 'utf8'))
  if (typeof crudoJson !== 'object' || crudoJson === null) {
    console.error('El archivo de totales no es un objeto.')
    process.exit(2)
  }
  const tabla = crudoJson as Record<string, unknown>
  const pdfs = readdirSync(ruta)
    .filter((nombre) => nombre.toLowerCase().endsWith('.pdf'))
    .sort()
  if (pdfs.length === 0) {
    console.error(`No hay PDF en ${ruta}`)
    process.exit(1)
  }
  let diferencias = 0
  let comparadas = 0
  const vistos = new Set(pdfs)
  for (const nombre of pdfs) {
    const informe = await leerInforme(join(ruta, nombre))
    console.log(informeTexto(join(ruta, nombre), informe).join('\n'))
    console.log('')
    if (!informe.cuadra) diferencias += informe.diferencias.length
    const crudo = tabla[nombre]
    if (crudo === undefined) {
      diferencias += 1
      console.log(`${nombre}: no está en el archivo de totales`)
      continue
    }
    const esperado = esperadoDe(crudo)
    if (esperado === null) {
      diferencias += 1
      console.log(`${nombre}: el total esperado no tiene la forma pedida`)
      continue
    }
    const contra = contraEsperado(nombre, informe, esperado)
    comparadas += contra.comparadas
    diferencias += contra.diferencias
    console.log(contra.texto.join('\n'))
    console.log('')
  }
  for (const clave of Object.keys(tabla)) {
    if (vistos.has(clave)) continue
    diferencias += 1
    console.log(`${clave}: figura en los totales y no hay PDF con ese nombre`)
  }
  console.log(`Celdas comparadas: ${comparadas}. Diferencias: ${diferencias}.`)
  process.exit(diferencias === 0 ? 0 : 1)
}

const informe = await leerInforme(ruta)
console.log(informeTexto(ruta, informe).join('\n'))
process.exit(informe.cuadra ? 0 : 1)
