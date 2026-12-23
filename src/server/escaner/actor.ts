import { bd, COLECCIONES } from '../firebase/admin.ts'
import { fallar } from '../errores.ts'
import type { Identidad } from '../auth/verificar.ts'
import { esSucursalDeCaja } from '../../domain/escaner/sucursal.ts'
import type { SucursalDeCaja } from '../../domain/escaner/sucursal.ts'
import { puedeUsarEscaner } from '../../domain/escaner/roles.ts'

export interface ActorDeCaja {
  readonly uid: string
  readonly sucursal: SucursalDeCaja
  readonly esAdmin: boolean
}

export async function exigirActorDeCaja(
  identidad: Identidad,
): Promise<ActorDeCaja> {
  if (!puedeUsarEscaner(identidad.rol)) {
    fallar('rol_insuficiente', { rol: identidad.rol })
  }
  const ficha = await bd()
    .collection(COLECCIONES.usuarios)
    .doc(identidad.uid)
    .get()
  const sucursal = ficha.get('sucursal')
  if (!esSucursalDeCaja(sucursal)) {
    fallar('peticion_invalida', { campo: 'sucursal' })
  }
  return {
    uid: identidad.uid,
    sucursal,
    esAdmin: identidad.rol === 'administrador' || identidad.rol === 'jefe',
  }
}

export function puedeGestionarPendiente(
  actor: Pick<ActorDeCaja, 'uid' | 'sucursal' | 'esAdmin'>,
  pendiente: { userId: unknown; sucursal: unknown },
): boolean {
  if (actor.esAdmin) return true
  if (typeof pendiente.userId === 'string' && actor.uid === pendiente.userId) {
    return true
  }
  return pendiente.sucursal === actor.sucursal
}
