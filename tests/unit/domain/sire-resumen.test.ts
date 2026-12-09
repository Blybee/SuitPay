import { describe, expect, it } from 'vitest'
import {
  contarDiferencias,
  fechaLima,
  fraseComprobantes,
  fraseFaltanEnSunat,
} from '#/features/sire/resumen.ts'
import {
  presentacionDeError,
  clasesDeControl,
} from '#/features/sire/errores-ui.ts'

describe('recuento del cruce', () => {
  it('cuenta filas con chip y aparte las que faltan en SUNAT', () => {
    const filas = [
      { serie: 'F001', numero: '1' },
      { serie: 'F001', numero: '2' },
    ]
    const avisos = [
      { serie: 'F001', numero: '1', codigo: 'igv' },
      { serie: 'F001', numero: '1', codigo: 'total' },
      { serie: 'B001', numero: '3', codigo: 'solo_suitpay' },
      { serie: 'F001', numero: '15', codigo: 'solo_suitpay' },
    ]
    expect(contarDiferencias(filas, avisos)).toEqual({
      conChip: 1,
      faltanEnSunat: 2,
    })
  })

  it('dice 1 comprobante y no parte a. m.', () => {
    expect(fraseComprobantes(1)).toBe('1 comprobante')
    expect(fraseComprobantes(28)).toBe('28 comprobantes')
    expect(fraseFaltanEnSunat(1)).toBe('y 1 que falta en SUNAT')
    expect(fechaLima('2026-03-09T15:22:00.000Z')).toBe(
      '9 mar. 2026, 10:22 a.\u00a0m.',
    )
  })
})

describe('errores en pantalla', () => {
  it('guarda el párrafo de operaciones en el detalle', () => {
    const largo =
      'El secreto SUITPAY_SOL_SIRE no existe. SuitPay no lo crea: hay que confirmar la región (fuera de Perú es un flujo transfronterizo, Ley 29733) y que los Data Access audit logs de Secret Manager estén activos, y recién entonces provisionarlo.'
    const vista = presentacionDeError(largo)
    expect(vista.corto).toBe(
      'SIRE aún no está activado para esta cuenta. Pide al administrador de la plataforma que lo active.',
    )
    expect(vista.detalle).toBe(largo)
    expect(
      presentacionDeError('No se pudo leer la propuesta.').detalle,
    ).toBeNull()
  })

  it('el campo con error no conserva el borde gris', () => {
    const clases = clasesDeControl('Falta el usuario SOL.')
    expect(clases.includes('border-aviso')).toBe(true) // pragma: allowlist secret
    expect(clases.includes('border-borde')).toBe(false) // pragma: allowlist secret
    expect(clasesDeControl(undefined).includes('border-borde')).toBe(true) // pragma: allowlist secret
  })
})
