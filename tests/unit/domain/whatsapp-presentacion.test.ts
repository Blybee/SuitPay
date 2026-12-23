import { describe, expect, it } from 'vitest'
import { limaTimeHm } from '../../../src/domain/escaner/fecha-lima.ts'
import {
  etiquetaProcesar,
  horaPagoORecepcion,
  lineaResultadoLote,
  tituloClienteFoto,
} from '../../../src/domain/whatsapp/presentacion.ts'

describe('presentación del tablero de WhatsApp', () => {
  it('la línea del lote nombra al cliente y traduce omitida y el motivo', () => {
    const linea = lineaResultadoLote({
      nombrePerfil: 'Cliente Lampa',
      telefono: '51900000001',
      hora: '11:19 a. m.',
      resultado: 'omitida',
      motivo: 'sin_tienda',
    })
    expect(linea).toBe('Cliente Lampa · 11:19 a. m. · omitida: sin tienda')
    expect(linea).not.toContain('wamid.')
    expect(linea).not.toContain('sin_tienda')
  })

  it('traduce no_reconocido y no deja el código crudo', () => {
    const linea = lineaResultadoLote({
      nombrePerfil: '',
      telefono: '51900000003',
      hora: '11:19 a. m.',
      resultado: 'error',
      motivo: 'no_reconocido',
    })
    expect(linea).toBe(
      '51900000003 · 11:19 a. m. · error: no se reconoció el pago',
    )
    expect(linea).not.toContain('no_reconocido')
  })

  it('si la foto no trae hora de pago, usa la recepción en Lima', () => {
    const unix = 1_700_000_000
    expect(horaPagoORecepcion('', unix)).toBe(limaTimeHm(unix * 1000))
    expect(horaPagoORecepcion('', unix)).not.toBe('')
    expect(horaPagoORecepcion('11:19', unix)).toBe('11:19')
  })

  it('sin nombre de perfil el título es Sin nombre', () => {
    expect(tituloClienteFoto('')).toBe('Sin nombre')
    expect(tituloClienteFoto('Cliente Lampa')).toBe('Cliente Lampa')
  })

  it('con una foto el botón dice pago en singular', () => {
    expect(etiquetaProcesar(1)).toBe('Procesar 1 pago')
    expect(etiquetaProcesar(1)).not.toBe('Procesar 1 pagos')
    expect(etiquetaProcesar(0)).toBe('Procesar pagos')
    expect(etiquetaProcesar(0)).not.toContain('0')
    expect(etiquetaProcesar(2)).toBe('Procesar 2 pagos')
  })
})
