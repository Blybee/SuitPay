import type {
  CampoDeMonto,
  CeldaHistorica,
  DiferenciaDeCuadre,
  MontosHistoricos,
} from './tipos.ts'

const ESPACIOS = /[\s\u00a0\u202f\u2007\u2009]/g

export function celdaCero(): CeldaHistorica {
  return { valor: 0, igv: 0, total: 0 }
}

export function montosCero(): MontosHistoricos {
  return { nacional: celdaCero(), extranjera: celdaCero() }
}

/**
 * `1 026.53` → 102653. `3 240 871.55` → 324087155. `-25 172.24` → -2517224.
 * El espacio es separador de miles; el punto es decimal y siempre trae dos dígitos.
 */
export function centimosDeMontoImpreso(texto: string): number | null {
  const limpio = texto.replace(ESPACIOS, '')
  const coincidencia = /^(-?)(\d+)\.(\d{2})$/.exec(limpio)
  if (coincidencia === null) return null
  const entero = Number(coincidencia[2])
  const fraccion = Number(coincidencia[3])
  if (!Number.isSafeInteger(entero)) return null
  const centimos = entero * 100 + fraccion
  return coincidencia[1] === '-' ? -centimos : centimos
}

export function sumarCeldas(celdas: readonly CeldaHistorica[]): CeldaHistorica {
  return celdas.reduce(
    (acumulado, celda) => ({
      valor: acumulado.valor + celda.valor,
      igv: acumulado.igv + celda.igv,
      total: acumulado.total + celda.total,
    }),
    celdaCero(),
  )
}

export function sumarMontos(
  lista: readonly MontosHistoricos[],
): MontosHistoricos {
  return {
    nacional: sumarCeldas(lista.map((montos) => montos.nacional)),
    extranjera: sumarCeldas(lista.map((montos) => montos.extranjera)),
  }
}

const CAMPOS: readonly CampoDeMonto[] = [
  'nacional.valor',
  'nacional.igv',
  'nacional.total',
  'extranjera.valor',
  'extranjera.igv',
  'extranjera.total',
]

export function leerCampo(
  montos: MontosHistoricos,
  campo: CampoDeMonto,
): number {
  const [moneda, clave] = campo.split('.') as [
    'nacional' | 'extranjera',
    'valor' | 'igv' | 'total',
  ]
  return montos[moneda][clave]
}

export function diferenciasDeMontos(
  ambito: DiferenciaDeCuadre['ambito'],
  tipo: string | undefined,
  impreso: MontosHistoricos,
  calculado: MontosHistoricos,
): DiferenciaDeCuadre[] {
  const diferencias: DiferenciaDeCuadre[] = []
  for (const campo of CAMPOS) {
    const izquierda = leerCampo(impreso, campo)
    const derecha = leerCampo(calculado, campo)
    if (izquierda === derecha) continue
    diferencias.push({
      ambito,
      ...(tipo === undefined ? {} : { tipo }),
      campo,
      impreso: izquierda,
      calculado: derecha,
    })
  }
  return diferencias
}
