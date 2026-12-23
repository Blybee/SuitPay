import type {
  EstadoDeVinculo,
  SucursalDeCruce,
} from './cruce-interno.ts'

export interface VentaVisible {
  readonly id: string
  readonly etiqueta: string
  readonly totalCentimos: number
  readonly medio: string
  readonly hora: string
  readonly sucursal: SucursalDeCruce
}

export interface FilaDePagoRecibido {
  readonly id: string
  readonly hora: string
  readonly fecha: string
  readonly medio: string
  readonly montoSoles: number
  readonly codigo: string
  readonly origen: string
  readonly pagador: string | null
  readonly sucursal: SucursalDeCruce
  readonly estadoVerificacion: string
  readonly vinculo: {
    readonly estado: EstadoDeVinculo | 'sin_propuesta'
    readonly certeza: string | null
    readonly ambiguo: boolean
    readonly ventaPropuestaId: string | null
    readonly ventaVinculadaId: string | null
    readonly ventaEtiqueta: string | null
  }
}

export interface ListadoDePagosRecibidos {
  readonly sucursal: SucursalDeCruce | null
  readonly pagos: readonly FilaDePagoRecibido[]
  readonly ventas: readonly VentaVisible[]
}
