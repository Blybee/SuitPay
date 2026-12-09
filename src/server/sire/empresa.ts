/**
 * Registro versionado de la empresa emisora.
 *
 * La semilla es la misma que usan los PDF internos. La primera lectura la
 * guarda como versión 1. El RUC de las credenciales SOL sale de aquí.
 */

import type { Firestore } from 'firebase-admin/firestore'
import { SEMILLA_EMPRESA } from '../../domain/empresa/registro.ts'
import { COLECCIONES, bd } from '../firebase/admin.ts'

export interface EmpresaVigente {
  readonly ruc: string
  readonly razonSocial: string
  readonly direccion: string
  readonly version: number
}

export async function empresaVigente(
  base: Firestore = bd(),
): Promise<EmpresaVigente> {
  const ref = base.collection(COLECCIONES.empresa).doc('vigente')
  return base.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (snap.exists) {
      const datos = snap.data() ?? {}
      return {
        ruc: String(datos['ruc'] ?? SEMILLA_EMPRESA.ruc),
        razonSocial: String(
          datos['razonSocial'] ?? SEMILLA_EMPRESA.razonSocial,
        ),
        direccion: String(datos['direccion'] ?? SEMILLA_EMPRESA.direccion),
        version: typeof datos['version'] === 'number' ? datos['version'] : 1,
      }
    }
    const creada: EmpresaVigente = { ...SEMILLA_EMPRESA, version: 1 }
    tx.set(ref, creada)
    return creada
  })
}
