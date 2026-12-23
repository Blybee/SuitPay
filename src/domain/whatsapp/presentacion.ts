import { limaTimeHm } from '../escaner/fecha-lima.ts'

/**
 * Textos del tablero y del lote. El cajero no ve ids internos ni motivos crudos.
 */

export function etiquetaResultadoLote(resultado: string): string {
  if (resultado === 'registrada') return 'registrada'
  if (resultado === 'en_duda') return 'en duda'
  if (resultado === 'omitida') return 'omitida'
  if (resultado === 'error') return 'error'
  return 'error'
}

export function etiquetaMotivoLote(motivo: string): string {
  if (motivo === 'sin_tienda') return 'sin tienda'
  if (motivo === 'sucursal') return 'de otra sucursal'
  if (motivo === 'ya_procesada') return 'ya procesada'
  if (motivo === 'no_marcada_pago') return 'no marcada como pago'
  if (motivo === 'quitada') return 'quitada del tablero'
  if (motivo === 'no_encontrada') return 'no encontrada'
  if (motivo === 'sin_medio') return 'sin imagen'
  if (motivo === 'sin_texto') return 'sin texto'
  if (motivo === 'no_reconocido') return 'no se reconoció el pago'
  if (motivo === 'registrada' || motivo === 'en_duda' || motivo === 'omitida') {
    return ''
  }
  if (motivo === 'error') return ''
  if (motivo.trim() === '') return ''
  return 'no se pudo completar'
}

export function lineaResultadoLote(entrada: {
  readonly nombrePerfil: string
  readonly telefono: string
  readonly hora: string
  readonly resultado: string
  readonly motivo: string
}): string {
  const cliente =
    entrada.nombrePerfil.trim() || entrada.telefono.trim() || 'Sin nombre'
  const resultado = etiquetaResultadoLote(entrada.resultado)
  const motivo = etiquetaMotivoLote(entrada.motivo)
  const detalle =
    (entrada.resultado === 'omitida' || entrada.resultado === 'error') &&
    motivo !== ''
      ? `${resultado}: ${motivo}`
      : resultado
  return `${cliente} · ${entrada.hora} · ${detalle}`
}

/** Hora del pago si se leyó; si no, la de recepción en Lima. */
export function horaPagoORecepcion(
  horaLeida: string,
  timestampUnix: number,
): string {
  const leida = horaLeida.trim()
  if (leida !== '') return leida
  const ms = timestampUnix > 0 ? timestampUnix * 1000 : Date.now()
  return limaTimeHm(ms)
}

export function tituloClienteFoto(nombrePerfil: string): string {
  const nombre = nombrePerfil.trim()
  return nombre === '' ? 'Sin nombre' : nombre
}

/** Sin selección no lleva número. Una foto va en singular. */
export function etiquetaProcesar(n: number): string {
  if (n <= 0) return 'Procesar pagos'
  if (n === 1) return 'Procesar 1 pago'
  return `Procesar ${n} pagos`
}
