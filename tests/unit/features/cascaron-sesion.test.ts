import { describe, expect, it } from 'vitest'
import { vistaDeCascaron } from '../../../src/features/sesion/cascaron.ts'

describe('vistaDeCascaron', () => {
  it('sin sesión, con el destino ya en /acceso, pinta la ruta pública y no vuelve a navegar', () => {
    expect(
      vistaDeCascaron({
        pathnameDestino: '/acceso',
        pathnameEnPantalla: '/',
        cargandoSesion: false, // pragma: allowlist secret
        sinSesion: true,
        rol: null,
      }),
    ).toBe('publica')
  })

  it('sin sesión, todavía en /, manda a /acceso una sola vez', () => {
    expect(
      vistaDeCascaron({
        pathnameDestino: '/',
        pathnameEnPantalla: '/',
        cargandoSesion: false, // pragma: allowlist secret
        sinSesion: true,
        rol: null,
      }),
    ).toBe('ir-a-acceso')
  })

  it('el jefe en el mostrador va a /fichaje, y no repite el salto cuando el destino ya es /fichaje', () => {
    expect(
      vistaDeCascaron({
        pathnameDestino: '/',
        pathnameEnPantalla: '/',
        cargandoSesion: false, // pragma: allowlist secret
        sinSesion: false, // pragma: allowlist secret
        rol: 'jefe',
      }),
    ).toBe('ir-a-fichaje')
    expect(
      vistaDeCascaron({
        pathnameDestino: '/fichaje',
        pathnameEnPantalla: '/',
        cargandoSesion: false, // pragma: allowlist secret
        sinSesion: false, // pragma: allowlist secret
        rol: 'jefe',
      }),
    ).toBe('esperando-fichaje')
  })

  it('sin sesión, /fichar y cada sucursal son públicas, y una sucursal inválida no redirige a acceso', () => {
    for (const pathname of [
      '/fichar',
      '/fichar/lampa',
      '/fichar/paruro',
      '/fichar/invalida',
    ]) {
      expect(
        vistaDeCascaron({
          pathnameDestino: pathname,
          pathnameEnPantalla: pathname,
          cargandoSesion: false, // pragma: allowlist secret
          sinSesion: true,
          rol: null,
        }),
      ).toBe('publica')
    }
  })

  it('sin sesión, una ruta que no es de fichar sigue yendo a acceso', () => {
    expect(
      vistaDeCascaron({
        pathnameDestino: '/fichar/lampa/extra',
        pathnameEnPantalla: '/fichar/lampa/extra',
        cargandoSesion: false, // pragma: allowlist secret
        sinSesion: true,
        rol: null,
      }),
    ).toBe('ir-a-acceso')
  })

  it('el jefe permanece en /fichar/lampa y /fichar/paruro', () => {
    for (const pathname of ['/fichar/lampa', '/fichar/paruro']) {
      expect(
        vistaDeCascaron({
          pathnameDestino: pathname,
          pathnameEnPantalla: pathname,
          cargandoSesion: false, // pragma: allowlist secret
          sinSesion: false, // pragma: allowlist secret
          rol: 'jefe',
        }),
      ).toBe('publica')
    }
  })

  it('el cajero en / va a /scanner y no pinta el mostrador', () => {
    expect(
      vistaDeCascaron({
        pathnameDestino: '/',
        pathnameEnPantalla: '/',
        cargandoSesion: false, // pragma: allowlist secret
        sinSesion: false, // pragma: allowlist secret
        rol: 'cajero',
      }),
    ).toBe('ir-a-escaner')
    expect(
      vistaDeCascaron({
        pathnameDestino: '/scanner',
        pathnameEnPantalla: '/',
        cargandoSesion: false, // pragma: allowlist secret
        sinSesion: false, // pragma: allowlist secret
        rol: 'cajero',
      }),
    ).toBe('esperando-escaner')
    expect(
      vistaDeCascaron({
        pathnameDestino: '/scanner',
        pathnameEnPantalla: '/scanner',
        cargandoSesion: false, // pragma: allowlist secret
        sinSesion: false, // pragma: allowlist secret
        rol: 'cajero',
      }),
    ).toBe('mostrador')
  })

  it('el jefe ya resuelto en /fichaje ve el mostrador de su ruta', () => {
    expect(
      vistaDeCascaron({
        pathnameDestino: '/fichaje',
        pathnameEnPantalla: '/fichaje',
        cargandoSesion: false, // pragma: allowlist secret
        sinSesion: false, // pragma: allowlist secret
        rol: 'jefe',
      }),
    ).toBe('mostrador')
  })
})
