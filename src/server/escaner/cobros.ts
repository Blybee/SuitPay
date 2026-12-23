import { FieldValue } from 'firebase-admin/firestore'
import { esErrorDeSuitPay, fallar } from '../errores.ts'
import { puedeBorrarCobro } from '../../domain/escaner/roles.ts'
import type { Identidad } from '../auth/verificar.ts'
import { paymentCol, pendingCol } from './yape-repo.ts'
import { exigirActorDeCaja } from './actor.ts'
import { cancelarYapePendiente } from './yape-pendientes.ts'

export async function verificarCobroManual(
  identidad: Identidad,
  paymentId: string,
): Promise<void> {
  try {
    await exigirActorDeCaja(identidad)
    const ref = paymentCol().doc(paymentId)
    const snap = await ref.get()
    if (!snap.exists) fallar('verificacion_manual_fallida', { recurso: 'cobro' })
    await ref.update({
      manualVerified: true, // pragma: allowlist secret
      manualVerifiedAt: FieldValue.serverTimestamp(),
    })
  } catch (error) {
    if (
      esErrorDeSuitPay(error) &&
      error.codigo === 'verificacion_manual_fallida'
    ) {
      throw error
    }
    fallar('verificacion_manual_fallida')
  }
}

export async function borrarCobro(
  identidad: Identidad,
  paymentId: string,
): Promise<void> {
  if (!puedeBorrarCobro(identidad.rol)) fallar('rol_insuficiente')
  const actor = await exigirActorDeCaja(identidad)
  const ref = paymentCol().doc(paymentId)
  const snap = await ref.get()
  if (!snap.exists) fallar('no_encontrado', { recurso: 'cobro' })
  const pendingId = snap.get('yapePendingId')
  const source = snap.get('source')
  if (
    source !== 'yape_notif' &&
    typeof pendingId === 'string' &&
    pendingId.trim() !== ''
  ) {
    try {
      await cancelarYapePendiente(actor, pendingId)
    } catch {
      const pending = await pendingCol().doc(pendingId).get()
      if (pending.exists) {
        const status = pending.get('status')
        if (status === 'waiting' || status === 'doubt') throw new Error('pending')
      }
    }
  }
  await ref.delete()
}
