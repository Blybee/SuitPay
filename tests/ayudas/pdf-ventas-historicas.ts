/**
 * PDF ficticio con la forma del resumen de ventas del sistema anterior.
 * Los importes son inventados. El archivo no lleva datos reales.
 */

const TAMANO = 8

const AFM: Record<string, number> = {
  ' ': 278,
  '-': 333,
  '.': 278,
  '/': 278,
  '*': 389,
  '0': 556,
  '1': 556,
  '2': 556,
  '3': 556,
  '4': 556,
  '5': 556,
  '6': 556,
  '7': 556,
  '8': 556,
  '9': 556,
  A: 667,
  B: 667,
  C: 722,
  D: 722,
  E: 611,
  F: 556,
  G: 778,
  H: 722,
  I: 278,
  J: 500,
  K: 667,
  L: 556,
  M: 833,
  N: 722,
  O: 778,
  P: 667,
  Q: 778,
  R: 722,
  S: 667,
  T: 611,
  U: 722,
  V: 667,
  W: 944,
  X: 667,
  Y: 667,
  Z: 611,
}

function anchoDe(texto: string): number {
  let unidades = 0
  for (const caracter of texto) unidades += AFM[caracter] ?? 600
  return (unidades * TAMANO) / 1000
}

function escapar(texto: string): string {
  return texto
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
}

function izquierda(x: number, y: number, texto: string): string {
  return `1 0 0 1 ${x.toFixed(2)} ${y} Tm (${escapar(texto)}) Tj\n`
}

function derecha(borde: number, y: number, texto: string): string {
  const x = borde - anchoDe(texto)
  return izquierda(x, y, texto)
}

export function textoDeCentimos(centimos: number): string {
  const signo = centimos < 0 ? '-' : ''
  const absoluto = Math.abs(centimos)
  const enteros = Math.trunc(absoluto / 100)
  const fraccion = String(absoluto % 100).padStart(2, '0')
  const miles = String(enteros).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `${signo}${miles}.${fraccion}`
}

interface Celdas {
  readonly valor: number
  readonly igv: number
  readonly total: number
}

interface FilaFuente {
  readonly fecha: string
  readonly tipo: string
  readonly comprobante: string
  readonly comprobantePartido?: boolean
  readonly cliente: readonly string[]
  readonly nacional: Celdas | null
  readonly extranjera: Celdas | null
  readonly fragmentarValor?: boolean
}

const FILAS: readonly FilaFuente[] = [
  {
    fecha: '15/01/2024',
    tipo: 'F/V01',
    comprobante: 'B003-0000007322',
    cliente: ['DISTRIBUIDORA', 'LOS ANDES S.A.C.'],
    nacional: { valor: 102_653, igv: 18_477, total: 121_130 },
    extranjera: null,
  },
  {
    fecha: '20/01/2024',
    tipo: 'F/V01',
    comprobante: 'B002-0000000555',
    cliente: ['IMPORTACIONES PACIFICO'],
    nacional: null,
    extranjera: { valor: 2_297, igv: 413, total: 2_710 },
  },
  {
    fecha: '02/02/2024',
    tipo: 'F/V01',
    comprobante: 'B005-0000008008',
    cliente: ['GRIFOS LIMA S.A.C.'],
    nacional: { valor: 324_087_155, igv: 58_335_688, total: 382_422_843 },
    extranjera: null,
    fragmentarValor: true,
  },
  {
    fecha: '16/01/2024',
    tipo: 'NVL',
    comprobante: '001 -0000002246',
    comprobantePartido: true,
    cliente: ['FERRETERIA', 'DEL CENTRO'],
    nacional: { valor: 10_000, igv: 1_800, total: 11_800 },
    extranjera: null,
  },
  {
    fecha: '17/01/2024',
    tipo: 'B/V01',
    comprobante: 'B004-0000001001',
    cliente: ['ANULADO'],
    nacional: { valor: 0, igv: 0, total: 0 },
    extranjera: null,
  },
  {
    fecha: '18/01/2024',
    tipo: 'N/CF*',
    comprobante: 'F003-0000000091',
    cliente: ['COMERCIAL RIO S.A.C.'],
    nacional: { valor: -2_517_224, igv: -453_100, total: -2_970_324 },
    extranjera: null,
  },
  {
    fecha: '21/01/2024',
    tipo: 'NVP',
    comprobante: '-0000017632',
    cliente: ['BODEGA NORTE E.I.R.L.'],
    nacional: { valor: 5_000, igv: 0, total: 5_000 },
    extranjera: null,
  },
  {
    fecha: '22/01/2024',
    tipo: 'C/B',
    comprobante: '0001-0000007006',
    cliente: ['TALLER SUR S.A.C.'],
    nacional: { valor: 1_000, igv: 180, total: 1_180 },
    extranjera: null,
  },
]

function sumar(filas: readonly FilaFuente[]): {
  nacional: Celdas
  extranjera: Celdas
} {
  const nacional = { valor: 0, igv: 0, total: 0 }
  const extranjera = { valor: 0, igv: 0, total: 0 }
  for (const fila of filas) {
    if (fila.nacional !== null) {
      nacional.valor += fila.nacional.valor
      nacional.igv += fila.nacional.igv
      nacional.total += fila.nacional.total
    }
    if (fila.extranjera !== null) {
      extranjera.valor += fila.extranjera.valor
      extranjera.igv += fila.extranjera.igv
      extranjera.total += fila.extranjera.total
    }
  }
  return { nacional, extranjera }
}

interface Columnas {
  readonly fecha: number
  readonly tipo: number
  readonly comprobante: number
  readonly cliente: number
  readonly valorN: number
  readonly igvN: number
  readonly totalN: number
  readonly valorE: number
  readonly igvE: number
  readonly totalE: number
}

function columnasDe(desplazamiento: number): Columnas {
  return {
    fecha: 28 + desplazamiento,
    tipo: 108 + desplazamiento,
    comprobante: 168 + desplazamiento,
    cliente: 330 + desplazamiento,
    valorN: 560 + desplazamiento,
    igvN: 640 + desplazamiento,
    totalN: 730 + desplazamiento,
    valorE: 820 + desplazamiento,
    igvE: 900 + desplazamiento,
    totalE: 980 + desplazamiento,
  }
}

function montoDerecha(
  cuerpo: string,
  borde: number,
  y: number,
  fragmentar: boolean,
): string {
  if (!fragmentar) return derecha(borde, y, cuerpo)
  const partes = cuerpo.split(' ')
  const anchoEspacio = anchoDe(' ')
  let x = borde - anchoDe(cuerpo)
  let salida = ''
  for (const parte of partes) {
    salida += izquierda(x, y, parte)
    x += anchoDe(parte) + anchoEspacio
  }
  return salida
}

function pintarMontos(
  cuerpo: string,
  columnas: Columnas,
  y: number,
  nacional: Celdas | null,
  extranjera: Celdas | null,
  fragmentarValor: boolean,
): string {
  let salida = cuerpo
  const pintar = (
    celda: Celdas | null,
    valor: number,
    igv: number,
    total: number,
    fragmentar: boolean,
  ) => {
    if (celda === null) return
    salida += montoDerecha(textoDeCentimos(celda.valor), valor, y, fragmentar)
    salida += derecha(igv, y, textoDeCentimos(celda.igv))
    salida += derecha(total, y, textoDeCentimos(celda.total))
  }
  pintar(
    nacional,
    columnas.valorN,
    columnas.igvN,
    columnas.totalN,
    fragmentarValor,
  )
  pintar(extranjera, columnas.valorE, columnas.igvE, columnas.totalE, false) // pragma: allowlist secret
  return salida
}

function pintarTotal(
  cuerpo: string,
  columnas: Columnas,
  y: number,
  etiqueta: string,
  suma: { nacional: Celdas; extranjera: Celdas },
): string {
  let salida = cuerpo + izquierda(columnas.fecha, y, etiqueta)
  salida = pintarMontos(
    salida,
    columnas,
    y,
    suma.nacional,
    suma.extranjera,
    false, // pragma: allowlist secret
  )
  return salida
}

function encabezado(columnas: Columnas, yTitulo: number): string {
  let cuerpo = ''
  cuerpo += izquierda(columnas.fecha, yTitulo, 'EMPRESA FICTICIA S.A.C.')
  cuerpo += izquierda(columnas.fecha, yTitulo - 14, 'Jr. Lampa 1062 - Lima')
  cuerpo += izquierda(columnas.fecha, yTitulo - 28, 'RESUMEN DE VENTAS')
  cuerpo += izquierda(
    columnas.fecha,
    yTitulo - 42,
    'DEL 01/01/2024 AL 31/12/2024',
  )
  cuerpo += izquierda(columnas.fecha, yTitulo - 56, 'VENTAS TOTAL')
  cuerpo += izquierda(columnas.fecha, yTitulo - 70, 'NOTA DE VENTA PARURO')
  const yCabecera = yTitulo - 96
  cuerpo += izquierda(columnas.fecha, yCabecera, 'FECHA')
  cuerpo += izquierda(columnas.tipo, yCabecera, 'T/D')
  cuerpo += izquierda(columnas.comprobante, yCabecera, 'COMPROBANTE')
  cuerpo += izquierda(columnas.cliente, yCabecera, 'CLIENTE')
  cuerpo += derecha(columnas.valorN, yCabecera, 'VALOR')
  cuerpo += derecha(columnas.igvN, yCabecera, 'IGV')
  cuerpo += derecha(columnas.totalN, yCabecera, 'TOTAL')
  cuerpo += derecha(columnas.valorE, yCabecera, 'VALOR')
  cuerpo += derecha(columnas.igvE, yCabecera, 'IGV')
  cuerpo += derecha(columnas.totalE, yCabecera, 'TOTAL')
  cuerpo += izquierda(columnas.valorN - 80, yCabecera + 12, 'MONEDA NACIONAL')
  cuerpo += izquierda(columnas.valorE - 90, yCabecera + 12, 'MONEDA EXTRANJERA')
  return cuerpo
}

function comprobanteEn(
  columnas: Columnas,
  y: number,
  fila: FilaFuente,
): string {
  if (fila.comprobantePartido !== true) {
    return izquierda(columnas.comprobante, y, fila.comprobante)
  }
  const partes = fila.comprobante.split(' ')
  const izquierdaTexto = partes[0] ?? ''
  const derechaTexto = partes.slice(1).join(' ')
  return (
    izquierda(columnas.comprobante, y, izquierdaTexto) +
    izquierda(
      columnas.comprobante + anchoDe(izquierdaTexto) + anchoDe(' '),
      y,
      derechaTexto,
    )
  )
}

function armarPdf(contenidos: readonly string[]): Uint8Array {
  const objetos: string[] = ['']
  const idsPagina: number[] = []
  objetos[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  for (let i = 0; i < contenidos.length; i += 1) {
    const idPagina = 4 + i * 2
    const idContenido = idPagina + 1
    idsPagina.push(idPagina)
    const stream = contenidos[i] ?? ''
    objetos[idContenido] =
      `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`
    objetos[idPagina] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1020 680] /Contents ${idContenido} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`
  }
  objetos[2] = `<< /Type /Pages /Kids [${idsPagina.map((id) => `${id} 0 R`).join(' ')}] /Count ${contenidos.length} >>`
  objetos[1] = '<< /Type /Catalog /Pages 2 0 R >>'

  let cuerpo = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (let id = 1; id < objetos.length; id += 1) {
    offsets[id] = Buffer.byteLength(cuerpo)
    cuerpo += `${id} 0 obj\n${objetos[id]}\nendobj\n`
  }
  const inicioXref = Buffer.byteLength(cuerpo)
  let xref = `xref\n0 ${objetos.length}\n0000000000 65535 f \n`
  for (let id = 1; id < objetos.length; id += 1) {
    xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  }
  cuerpo += xref
  cuerpo += `trailer\n<< /Size ${objetos.length} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`
  return new Uint8Array(Buffer.from(cuerpo))
}

function grupos(): { tipo: string; filas: FilaFuente[] }[] {
  const salida: { tipo: string; filas: FilaFuente[] }[] = []
  for (const fila of FILAS) {
    const ultimo = salida.at(-1)
    if (ultimo === undefined || ultimo.tipo !== fila.tipo) {
      salida.push({ tipo: fila.tipo, filas: [fila] })
    } else {
      ultimo.filas.push(fila)
    }
  }
  return salida
}

/**
 * Página 1 más apretada. El nombre de la nota de venta Lampa queda partido
 * y la segunda mitad cae debajo del encabezado de la página 2.
 */
export function pdfDeVentasHistoricas(): Uint8Array {
  const apretada = columnasDe(0)
  const holgada = columnasDe(10)
  const bloques = grupos()
  const primera = bloques[0]
  const nvl = bloques[1]
  if (
    primera === undefined ||
    nvl === undefined ||
    nvl.filas[0] === undefined
  ) {
    throw new Error('fixture_incompleto')
  }

  let pagina1 = 'BT\n/F1 8 Tf\n'
  pagina1 += encabezado(apretada, 650)
  let y = 530
  pagina1 += izquierda(apretada.fecha, y, `TIPO DE DOCUMENTO ${primera.tipo}`)
  y -= 16
  for (const fila of primera.filas) {
    pagina1 += izquierda(apretada.fecha, y, fila.fecha)
    pagina1 += izquierda(apretada.tipo, y, fila.tipo)
    pagina1 += comprobanteEn(apretada, y, fila)
    pagina1 += izquierda(apretada.cliente, y, fila.cliente[0] ?? '')
    pagina1 = pintarMontos(
      pagina1,
      apretada,
      y,
      fila.nacional,
      fila.extranjera,
      fila.fragmentarValor === true,
    )
    const resto = fila.cliente.slice(1)
    for (const linea of resto) {
      y -= 12
      pagina1 += izquierda(apretada.cliente, y, linea)
    }
    y -= 16
  }
  pagina1 = pintarTotal(
    pagina1,
    apretada,
    y,
    `TOTAL TIPO DE DOCUMENTO ${primera.tipo}`,
    sumar(primera.filas),
  )
  y -= 22
  pagina1 += izquierda(apretada.fecha, y, `TIPO DE DOCUMENTO ${nvl.tipo}`)
  y -= 16
  const filaNvl = nvl.filas[0]
  pagina1 += izquierda(apretada.fecha, y, filaNvl.fecha)
  pagina1 += izquierda(apretada.tipo, y, filaNvl.tipo)
  pagina1 += comprobanteEn(apretada, y, filaNvl)
  pagina1 += izquierda(apretada.cliente, y, filaNvl.cliente[0] ?? '')
  pagina1 = pintarMontos(
    pagina1,
    apretada,
    y,
    filaNvl.nacional,
    filaNvl.extranjera,
    false, // pragma: allowlist secret
  )
  pagina1 += 'ET\n'

  let pagina2 = 'BT\n/F1 8 Tf\n'
  pagina2 += encabezado(holgada, 650)
  let y2 = 530
  pagina2 += izquierda(holgada.cliente, y2, filaNvl.cliente[1] ?? '')
  y2 -= 18
  pagina2 = pintarTotal(
    pagina2,
    holgada,
    y2,
    `TOTAL TIPO DE DOCUMENTO ${nvl.tipo}`,
    sumar(nvl.filas),
  )
  y2 -= 24
  for (const bloque of bloques.slice(2)) {
    pagina2 += izquierda(holgada.fecha, y2, `TIPO DE DOCUMENTO ${bloque.tipo}`)
    y2 -= 18
    for (const fila of bloque.filas) {
      pagina2 += izquierda(holgada.fecha, y2, fila.fecha)
      pagina2 += izquierda(holgada.tipo, y2, fila.tipo)
      pagina2 += comprobanteEn(holgada, y2, fila)
      pagina2 += izquierda(holgada.cliente, y2, fila.cliente[0] ?? '')
      pagina2 = pintarMontos(
        pagina2,
        holgada,
        y2,
        fila.nacional,
        fila.extranjera,
        fila.fragmentarValor === true,
      )
      y2 -= 18
    }
    pagina2 = pintarTotal(
      pagina2,
      holgada,
      y2,
      `TOTAL TIPO DE DOCUMENTO ${bloque.tipo}`,
      sumar(bloque.filas),
    )
    y2 -= 24
  }
  pagina2 = pintarTotal(pagina2, holgada, y2, 'TOTAL GENERAL', sumar(FILAS))
  pagina2 += 'ET\n'

  return armarPdf([pagina1, pagina2])
}

/**
 * Filas inventadas del encabezado partido. Los céntimos están repetidos en el
 * test: si el generador y la afirmación se copian el uno al otro, el cuadre
 * deja de comprobar el PDF.
 */
const FILAS_PARTIDAS: readonly FilaFuente[] = [
  {
    fecha: '15/03/2024',
    tipo: 'F/V01',
    comprobante: 'B002-0000000101',
    cliente: ['ANDES FICTICIOS S.A.C.'],
    nacional: { valor: 10_000, igv: 1_800, total: 11_800 },
    extranjera: null,
  },
  {
    fecha: '10/04/2024',
    tipo: 'F/V02',
    comprobante: 'B003-0000000202',
    cliente: ['IMPORTADORA FICTICIA S.A.C.'],
    nacional: null,
    extranjera: { valor: 2_297, igv: 413, total: 2_710 },
  },
  {
    fecha: '11/04/2024',
    tipo: 'C/B',
    comprobante: '0001-0000000303',
    cliente: ['TALLER FICTICIO S.A.C.'],
    nacional: { valor: 5_000, igv: 900, total: 5_900 },
    extranjera: null,
  },
]

/**
 * Encabezado como en el PDF del sistema anterior: tres líneas a 8 pt.
 * `COMPROB.` arriba, `FECHA | T/D | CLIENTE` en el medio, `PAGO` y los dos
 * grupos `VALOR VTA. | IGV | TOTAL` abajo. El título es «NOTA DE VENTA
 * PARURO»; la dirección sigue diciendo Jr. Lampa y no hay «VENTAS TOTAL».
 * Después de los soles hay una sección «MONEDA EXTRANJERA».
 */
export function pdfDeEncabezadoPartido(): Uint8Array {
  const columnas = columnasDe(0)
  const yComprob = 560
  const yFecha = yComprob - 8
  const yMontos = yFecha - 8
  let cuerpo = 'BT\n/F1 8 Tf\n'
  cuerpo += izquierda(columnas.fecha, 640, 'EMPRESA FICTICIA S.A.C.')
  cuerpo += izquierda(columnas.fecha, 626, 'Jr. Lampa 1062 - Lima')
  cuerpo += izquierda(columnas.fecha, 612, 'RESUMEN DE VENTAS')
  cuerpo += izquierda(columnas.fecha, 598, 'NOTA DE VENTA PARURO')
  cuerpo += izquierda(columnas.comprobante, yComprob, 'COMPROB.')
  cuerpo += izquierda(columnas.fecha, yFecha, 'FECHA')
  cuerpo += izquierda(columnas.tipo, yFecha, 'T/D')
  cuerpo += izquierda(columnas.cliente, yFecha, 'CLIENTE')
  cuerpo += izquierda(columnas.comprobante, yMontos, 'PAGO')
  cuerpo += derecha(columnas.valorN, yMontos, 'VALOR VTA.')
  cuerpo += derecha(columnas.igvN, yMontos, 'IGV')
  cuerpo += derecha(columnas.totalN, yMontos, 'TOTAL')
  cuerpo += derecha(columnas.valorE, yMontos, 'VALOR VTA.')
  cuerpo += derecha(columnas.igvE, yMontos, 'IGV')
  cuerpo += derecha(columnas.totalE, yMontos, 'TOTAL')

  let y = 520
  const soles = FILAS_PARTIDAS[0]
  if (soles === undefined) throw new Error('fixture_incompleto')
  cuerpo += izquierda(columnas.fecha, y, `TIPO DE DOCUMENTO ${soles.tipo}`)
  y -= 18
  cuerpo += izquierda(columnas.fecha, y, soles.fecha)
  cuerpo += izquierda(columnas.tipo, y, soles.tipo)
  cuerpo += comprobanteEn(columnas, y, soles)
  cuerpo += izquierda(columnas.cliente, y, soles.cliente[0] ?? '')
  cuerpo = pintarMontos(
    cuerpo,
    columnas,
    y,
    soles.nacional,
    soles.extranjera,
    soles.fragmentarValor === true,
  )
  y -= 18
  cuerpo = pintarTotal(
    cuerpo,
    columnas,
    y,
    `TOTAL TIPO DE DOCUMENTO ${soles.tipo}`,
    sumar([soles]),
  )
  y -= 22
  cuerpo += izquierda(columnas.fecha, y, 'MONEDA EXTRANJERA')
  y -= 18
  for (const fila of FILAS_PARTIDAS.slice(1)) {
    cuerpo += izquierda(columnas.fecha, y, `TIPO DE DOCUMENTO ${fila.tipo}`)
    y -= 18
    cuerpo += izquierda(columnas.fecha, y, fila.fecha)
    cuerpo += izquierda(columnas.tipo, y, fila.tipo)
    cuerpo += comprobanteEn(columnas, y, fila)
    cuerpo += izquierda(columnas.cliente, y, fila.cliente[0] ?? '')
    cuerpo = pintarMontos(
      cuerpo,
      columnas,
      y,
      fila.nacional,
      fila.extranjera,
      fila.fragmentarValor === true,
    )
    y -= 18
    cuerpo = pintarTotal(
      cuerpo,
      columnas,
      y,
      `TOTAL TIPO DE DOCUMENTO ${fila.tipo}`,
      sumar([fila]),
    )
    y -= 22
  }
  cuerpo = pintarTotal(
    cuerpo,
    columnas,
    y,
    'TOTAL GENERAL',
    sumar(FILAS_PARTIDAS),
  )
  cuerpo += 'ET\n'
  return armarPdf([cuerpo])
}
