import { readFileSync } from 'node:fs'
import { extraerPaginas } from '../src/domain/padron/extraer-pdf.ts'
import {
  bytesDeDocumento,
  documentoDeMes,
} from '../src/domain/ventas-historicas/documento.ts'
import { leerCampo } from '../src/domain/ventas-historicas/montos.ts'
import { interpretarVentasHistoricas } from '../src/domain/ventas-historicas/parsear.ts'
import type {
  CampoDeMonto,
  MontosHistoricos,
} from '../src/domain/ventas-historicas/tipos.ts'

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

const ruta = process.argv[2]
if (ruta === undefined || ruta.length === 0) {
  console.error(
    'Uso: node --experimental-strip-types scripts/comparar-ventas-historicas.ts <pdf>',
  )
  process.exit(2)
}

const bytes = new Uint8Array(readFileSync(ruta))
const paginas = await extraerPaginas(bytes)
const informe = interpretarVentasHistoricas(paginas)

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

console.log(lineas.join('\n'))
process.exit(informe.cuadra ? 0 : 1)
