import type { LocalHistorico } from '../../domain/ventas-historicas/tipos.ts'
import type { Identidad } from '../auth/verificar.ts'
import { exigirRol } from '../auth/verificar.ts'
import { listarResumenes, leerMes } from './leer.ts'
import type { MesConsultado, ResumenDeAnio } from './leer.ts'
import { persistirInforme } from './persistir.ts'
import type { ResultadoDeImportacion } from './persistir.ts'
import { informeDesdePdf, vistaDeCuadre } from './preparar.ts'
import type { VistaDeCuadre } from './preparar.ts'

export async function previsualizarVentasHistoricas(
  bytes: Uint8Array,
  identidad: Identidad,
): Promise<VistaDeCuadre> {
  exigirRol(identidad, ['administrador'])
  const informe = await informeDesdePdf(bytes)
  return vistaDeCuadre(informe)
}

export async function confirmarVentasHistoricas(
  bytes: Uint8Array,
  identidad: Identidad,
): Promise<ResultadoDeImportacion> {
  exigirRol(identidad, ['administrador'])
  const informe = await informeDesdePdf(bytes)
  return persistirInforme(informe)
}

export async function consultarResumenesHistoricos(
  local: LocalHistorico,
  identidad: Identidad,
): Promise<readonly ResumenDeAnio[]> {
  exigirRol(identidad, ['administrador', 'jefe'])
  return listarResumenes(local)
}

export async function consultarMesHistorico(
  local: LocalHistorico,
  periodo: string,
  identidad: Identidad,
): Promise<MesConsultado | null> {
  exigirRol(identidad, ['administrador', 'jefe'])
  return leerMes(local, periodo)
}
