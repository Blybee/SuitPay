import { afterEach, describe, expect, it } from 'vitest'
import { agruparAvisos } from '#/domain/sire/cruce.ts'
import type { AvisoDeCruce } from '#/domain/sire/cruce.ts'
import { solesEnPantalla } from '#/domain/sire/montos.ts'
import { parsearTextoRvie } from '#/domain/sire/rvie.ts'
import { textoDeZip } from '#/server/sire/zip.ts'
import {
  cierreDeCruce,
  contarDiferencias,
  fraseDeLaPestana,
} from '#/features/sire/resumen.ts'
import {
  crearSesionDemo,
  demoDeBusqueda,
  PERIODO_DEMO,
  resolverModoDemo,
} from '#/features/sire/sireDemo.ts'
import type { SesionDemo } from '#/features/sire/sireDemo.ts'

const CLAVE = 'suitpay:sire:demo'

function digitoRuc(ruc: string): number {
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]
  let suma = 0
  for (let i = 0; i < 10; i += 1) suma += Number(ruc[i]) * (pesos[i] ?? 0)
  const resto = 11 - (suma % 11)
  if (resto === 10) return 0
  if (resto === 11) return 1
  return resto
}

function rucValido(ruc: string): boolean {
  return /^\d{11}$/.test(ruc) && digitoRuc(ruc) === Number(ruc[10])
}

function isoDeSunat(fecha: string): string | null {
  const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fecha)
  if (partes === null) return null
  return `${partes[3]}-${partes[2]}-${partes[1]}`
}

function cierraIgv(base: number, igv: number, total: number): boolean {
  return base * 18 === igv * 100 && total === base + igv
}

afterEach(() => {
  sessionStorage.clear()
})

describe('flag del modo demo', () => {
  it('?demo=1 persiste, sin query lo lee y ?demo=0 lo borra', () => {
    expect(sessionStorage.getItem(CLAVE)).toBeNull()
    expect(resolverModoDemo('?demo=1', sessionStorage)).toBe(true)
    expect(sessionStorage.getItem(CLAVE)).toBe('1')
    expect(resolverModoDemo('', sessionStorage)).toBe(true)
    expect(resolverModoDemo('?periodo=2026-12', sessionStorage)).toBe(true)
    expect(resolverModoDemo('?demo=0', sessionStorage)).toBe(false) // pragma: allowlist secret
    expect(sessionStorage.getItem(CLAVE)).toBeNull()
    expect(resolverModoDemo('', sessionStorage)).toBe(false) // pragma: allowlist secret
  })

  it('un valor distinto de 0 o 1 no enciende ni borra la sesión', () => {
    expect(resolverModoDemo('?demo=2', sessionStorage)).toBe(false) // pragma: allowlist secret
    expect(sessionStorage.getItem(CLAVE)).toBeNull()
    sessionStorage.setItem(CLAVE, '1')
    expect(resolverModoDemo('?demo=si', sessionStorage)).toBe(true)
    expect(sessionStorage.getItem(CLAVE)).toBe('1')
    expect(demoDeBusqueda({ demo: '1' })).toBe('1')
    expect(demoDeBusqueda({ demo: 0 })).toBe('0')
    expect(demoDeBusqueda({ demo: '2' })).toBeNull()
    expect(demoDeBusqueda({})).toBeNull()
  })
})

describe('fixture de noviembre 2026', () => {
  it('cuadra IGV, fechas y el cruce real entre ventas, compras y diferencias', () => {
    const sesion = crearSesionDemo()
    const otra = crearSesionDemo()
    expect(sesion.periodo).toBe(PERIODO_DEMO)
    expect(sesion.periodo).toBe('2026-11')
    expect(sesion.avisos()).toEqual(otra.avisos())

    const ventas = sesion.propuestaVentas()
    const compras = sesion.propuestaCompras()
    const avisosVentas = sesion.avisosVentas()
    const avisosCompras = sesion.avisosCompras()

    for (const fila of ventas) {
      expect(fila.periodo).toBe('202611')
      expect(isoDeSunat(fila.fechaEmision)).toMatch(/^2026-11-/)
      expect(
        cierraIgv(fila.baseCentimos, fila.igvCentimos, fila.totalCentimos),
      ).toBe(true)
      if (fila.tipoDocumentoCliente === '6') {
        expect(rucValido(fila.numeroDocumentoCliente)).toBe(true)
      }
      if (fila.tipoDocumentoCliente === '1') {
        expect(fila.numeroDocumentoCliente).toMatch(/^\d{8}$/)
      }
    }
    expect(ventas.map((fila) => fila.tipoComprobante)).toContain('07')
    expect(ventas.some((fila) => fila.serie === 'B001')).toBe(true)
    expect(ventas.some((fila) => fila.serie === 'F001')).toBe(true)

    for (const fila of compras) {
      expect(isoDeSunat(fila.fechaEmision)).toMatch(/^2026-11-/)
      expect(
        cierraIgv(fila.baseCentimos, fila.igvCentimos, fila.totalCentimos),
      ).toBe(true)
      expect(rucValido(fila.numeroDocumentoProveedor)).toBe(true)
      expect(fila.serie === 'E001' || fila.serie === 'F001').toBe(true)
    }

    const sinAviso = ventas
      .filter(
        (fila) =>
          !avisosVentas.some(
            (aviso) =>
              aviso.serie === fila.serie && aviso.numero === fila.numero,
          ),
      )
      .map((fila) => fila.tipoComprobante)
      .sort()
    expect(sinAviso).toEqual(['01', '03', '07'])
    expect(avisosVentas.map((aviso) => aviso.codigo).sort()).toEqual([
      'base',
      'fecha',
      'igv',
      'solo_suitpay',
      'solo_sunat',
      'total',
    ])

    const fecha = avisosVentas.find((aviso) => aviso.codigo === 'fecha')
    expect(fecha).toBeDefined()
    const sunat = isoDeSunat(fecha?.sunat ?? '')
    expect(sunat).toMatch(/^2026-11-/)
    expect(fecha?.suitpay).toMatch(/^2026-11-/)
    expect(sunat).not.toBe(fecha?.suitpay)

    const base = avisosVentas.find((aviso) => aviso.codigo === 'base')
    expect(base).toBeDefined()
    expect(
      avisosVentas.some(
        (aviso) => aviso.codigo === 'igv' && aviso.numero === base?.numero,
      ),
    ).toBe(true)
    expect(
      avisosVentas.some(
        (aviso) => aviso.codigo === 'total' && aviso.numero === base?.numero,
      ),
    ).toBe(true)

    const agrupadasVentas = agruparAvisos(avisosVentas)
    expect(contarDiferencias(ventas, agrupadasVentas)).toEqual({
      conChip: 3,
      faltanEnSunat: 1,
    })
    expect(cierreDeCruce(ventas, agrupadasVentas)).toBe(
      '3 con diferencias y 1 que falta en SUNAT.',
    )

    expect(avisosCompras.map((aviso) => aviso.codigo)).toEqual([
      'solo_sunat',
      'solo_sunat',
      'solo_sunat',
      'proveedor_ausente',
    ])
    const agrupadasCompras = agruparAvisos(avisosCompras)
    expect(contarDiferencias(compras, agrupadasCompras)).toEqual({
      conChip: 3,
      faltanEnSunat: 0,
    })
    expect(cierreDeCruce(compras, agrupadasCompras)).toBe('3 con diferencias.')

    const diferencias = agruparAvisos(sesion.avisos())
    expect(diferencias).toHaveLength(
      agrupadasVentas.length + agrupadasCompras.length,
    )
    expect(fraseDeLaPestana(diferencias)).toBe(
      '9 diferencias en 7 comprobantes',
    )
    expect(
      diferencias.some((aviso) => aviso.codigo === 'proveedor_ausente'),
    ).toBe(false) // pragma: allowlist secret
    expect(
      diferencias.some(
        (aviso) => aviso.documento !== '' && aviso.nombreTercero !== '',
      ),
    ).toBe(true)
  })

  it('registrar el proveedor ausente vuelve a cruzar con el motor', () => {
    const sesion = crearSesionDemo()
    const ausente = sesion
      .avisosCompras()
      .find((aviso) => aviso.codigo === 'proveedor_ausente')
    expect(ausente?.documento).toMatch(/^\d{11}$/)
    expect(ausente?.nombreTercero.length).toBeGreaterThan(0)
    const ventasAntes = sesion.avisosVentas()

    sesion.registrarProveedor({
      numeroDocumento: ausente?.documento ?? '',
      razonSocial: 'OTRO NOMBRE S.A.C.',
      tipoDocumento: '6',
    })
    const conOtroNombre = sesion.avisosCompras()
    expect(
      conOtroNombre.some((aviso) => aviso.codigo === 'proveedor_ausente'),
    ).toBe(false) // pragma: allowlist secret
    expect(
      conOtroNombre.some(
        (aviso) =>
          aviso.codigo === 'razon_social' && aviso.numero === ausente?.numero,
      ),
    ).toBe(true)

    const limpia = crearSesionDemo()
    const falta = avisoAusente(limpia)
    limpia.registrarProveedor({
      numeroDocumento: falta.documento,
      razonSocial: falta.nombreTercero,
      tipoDocumento: '6',
    })
    const compras = limpia.avisosCompras()
    expect(compras.some((aviso) => aviso.codigo === 'proveedor_ausente')).toBe(
      false, // pragma: allowlist secret
    )
    expect(compras.some((aviso) => aviso.codigo === 'razon_social')).toBe(false) // pragma: allowlist secret
    expect(
      compras.filter((aviso) => aviso.numero === falta.numero).map((a) => a.codigo),
    ).toEqual(['solo_sunat'])
    expect(limpia.avisosVentas()).toEqual(ventasAntes)
    const fila = agruparAvisos(limpia.avisos()).find(
      (aviso) => aviso.libro === 'rce' && aviso.numero === falta.numero,
    )
    expect(fila?.documento).toBe('')
    expect(fila?.cuenta).toBe(1)
    expect(fraseDeLaPestana(agruparAvisos(limpia.avisos()))).toBe(
      '9 diferencias en 7 comprobantes',
    )
  })

  it('el ZIP de ventas es el TXT real de lo emitido en SuitPay, no la propuesta', () => {
    const sesion = crearSesionDemo()
    const exportado = sesion.exportarRvie()
    const leido = textoDeZip(
      Uint8Array.from(atob(exportado.zipBase64), (caracter) =>
        caracter.charCodeAt(0),
      ),
    )
    expect(leido).toBe(exportado.texto)
    expect(exportado.nombre).toBe('LE205356439982026110014040002OIM2.TXT')
    expect(exportado.lineas).toBe(5)

    const filas = parsearTextoRvie(exportado.texto)
    expect(filas).toHaveLength(5)
    for (const fila of filas) {
      expect(fila.periodo).toBe('202611')
      expect(isoDeSunat(fila.fechaEmision)).toMatch(/^2026-11-/)
      expect(
        cierraIgv(fila.baseCentimos, fila.igvCentimos, fila.totalCentimos),
      ).toBe(true)
      expect(rucValido(fila.rucEmisor)).toBe(true)
    }

    const base = sesion.avisosVentas().find((aviso) => aviso.codigo === 'base')
    const soloSunat = sesion
      .avisosVentas()
      .find((aviso) => aviso.codigo === 'solo_sunat')
    const propuesta = sesion
      .propuestaVentas()
      .find(
        (fila) => fila.serie === base?.serie && fila.numero === base.numero,
      )
    const local = filas.find(
      (fila) => fila.serie === base?.serie && fila.numero === base.numero,
    )
    expect(propuesta).toBeDefined()
    expect(local).toBeDefined()
    expect(propuesta?.baseCentimos).not.toBe(local?.baseCentimos)
    expect(solesEnPantalla(propuesta?.baseCentimos ?? 0)).toBe(base?.sunat)
    expect(solesEnPantalla(local?.baseCentimos ?? 0)).toBe(base?.suitpay)
    expect(
      filas.some(
        (fila) =>
          fila.serie === soloSunat?.serie && fila.numero === soloSunat.numero,
      ),
    ).toBe(false) // pragma: allowlist secret

    const credenciales = sesion.credenciales()
    expect(credenciales.ruc).toBe('20535643998')
    expect(rucValido(credenciales.ruc)).toBe(true)
    expect(credenciales.razonSocial).toBe(
      'Distribuidora Salomon Pacifico S.A.C.',
    )
    expect(credenciales.configurada).toBe(true)
    expect(JSON.stringify(credenciales)).not.toMatch(/clave|secret|password/i)
  })
})

function avisoAusente(sesion: SesionDemo): AvisoDeCruce {
  const aviso = sesion
    .avisosCompras()
    .find((candidato) => candidato.codigo === 'proveedor_ausente')
  if (aviso === undefined) {
    throw new Error('el fixture no produjo proveedor_ausente')
  }
  return aviso
}
