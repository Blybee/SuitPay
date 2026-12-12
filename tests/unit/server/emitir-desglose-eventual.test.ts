import { describe, expect, it } from 'vitest'
import { emitirComprobante } from '#/server/emision/emitir.ts'
import { codigoTipoDocumentoCliente } from '#/server/proveedor/factpro/emitir.ts'
import { montarEscenario, peticion } from './ayudas-emision.ts'

describe('emisión con desglose y cliente eventual', () => {
  it('guarda el desglose del emisor y el cliente que se envió', async () => {
    const escenario = montarEscenario()
    escenario.proveedor.fijarDesglose({
      baseImponibleCentimos: 1_000,
      igvCentimos: 200,
      exoneradoCentimos: 500,
      inafectoCentimos: 800,
      icbperCentimos: 0,
      totalCentimos: 2_500,
    })
    escenario.proveedor.fijarClienteEnviado({
      tipoDocumento: 'SIN_DOCUMENTO',
      numeroDocumento: '00000000',
      denominacion: 'Puesto 4',
    })

    const respuesta = await emitirComprobante(escenario.contexto, peticion())
    const guardado = await escenario.almacen.leerComprobante(
      respuesta.comprobanteId,
    )

    expect(guardado?.desglose).toEqual({
      baseImponibleCentimos: 1_000,
      igvCentimos: 200,
      exoneradoCentimos: 500,
      inafectoCentimos: 800,
      icbperCentimos: 0,
      totalCentimos: 2_500,
    })
    expect(guardado?.cliente).toMatchObject({
      denominacion: 'Puesto 4',
      numeroDocumento: '00000000',
      eventual: true,
    })
  })

  it('el código que viaja al proveedor no es el de la tabla 1 de SUNAT', () => {
    expect(codigoTipoDocumentoCliente('RUC')).toBe('4')
    expect(codigoTipoDocumentoCliente('DNI')).toBe('2')
  })
})
