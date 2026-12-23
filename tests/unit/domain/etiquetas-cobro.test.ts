import { describe, expect, it } from 'vitest'
import {
  etiquetaDeOrigen,
  fechaDdMmAaaa,
  fechaIsoDesdeDdMmAaaa,
  nombreDeSucursal,
} from '../../../src/domain/escaner/etiquetas-cobro.ts'
import { sucursalDeConsultaDePagos } from '../../../src/domain/conciliacion/alcance.ts'

describe('etiquetas de cobro', () => {
  it('traduce el origen crudo a una etiqueta de caja', () => {
    expect(etiquetaDeOrigen('yape_notif')).toBe('Aviso Yape')
    expect(etiquetaDeOrigen('ocr')).toBe('Foto')
    expect(etiquetaDeOrigen('apk')).toBe('APK')
    expect(etiquetaDeOrigen('listener')).toBe('Listener')
    expect(etiquetaDeOrigen('gemini')).toBe('IA')
    expect(etiquetaDeOrigen('yape_notif')).not.toBe('yape_notif')
  })

  it('muestra la fecha en día/mes/año, no en mes/día', () => {
    expect(fechaDdMmAaaa('2026-12-23')).toBe('23/12/2026')
    expect(fechaDdMmAaaa('2026-12-23')).not.toBe('12/23/2026')
    expect(fechaIsoDesdeDdMmAaaa('23/12/2026')).toBe('2026-12-23')
    expect(fechaIsoDesdeDdMmAaaa('12/23/2026')).toBeNull()
    expect(fechaIsoDesdeDdMmAaaa('31/02/2026')).toBeNull()
  })

  it('escribe la sucursal con mayúscula inicial', () => {
    expect(nombreDeSucursal('lampa')).toBe('Lampa')
    expect(nombreDeSucursal('paruro')).toBe('Paruro')
  })
})

describe('alcance de pagos por sucursal', () => {
  it('el cajero de Lampa no consulta Paruro aunque pida esa tienda', () => {
    expect(
      sucursalDeConsultaDePagos(
        { esAdmin: false, sucursal: 'lampa' }, // pragma: allowlist secret
        'paruro',
      ),
    ).toBe('lampa')
  })

  it('el jefe sin filtro ve todas las tiendas y con Paruro solo esa', () => {
    expect(
      sucursalDeConsultaDePagos({ esAdmin: true, sucursal: 'lampa' }, undefined),
    ).toBeUndefined()
    expect(
      sucursalDeConsultaDePagos({ esAdmin: true, sucursal: 'lampa' }, 'paruro'),
    ).toBe('paruro')
  })
})
