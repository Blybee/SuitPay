import { fallar } from '../errores.ts'
import { bd, COLECCIONES } from '../firebase/admin.ts'
import { exigirActorDeCaja } from '../escaner/actor.ts'
import type { Identidad } from '../auth/verificar.ts'
import { esSucursalDeCaja } from '../../domain/escaner/sucursal.ts'
import type { SucursalDeCaja } from '../../domain/escaner/sucursal.ts'
import { cajeroVeFoto } from '../../domain/whatsapp/sucursal-numero.ts'
import { esEstadoDeFotoWhatsApp } from '../../domain/whatsapp/estados.ts'
import type { EstadoDeFotoWhatsApp } from '../../domain/whatsapp/estados.ts'
import { leerMedioWhatsApp } from './almacen.ts'

export interface FotoTablero {
  readonly id: string
  readonly nombrePerfil: string
  readonly telefono: string
  readonly timestampUnix: number
  readonly sucursal: SucursalDeCaja | null
  readonly estado: EstadoDeFotoWhatsApp
  readonly procesada: boolean
  readonly mimeType: string
  readonly phoneNumberId: string
}

function fotoDesdeDoc(
  id: string,
  data: FirebaseFirestore.DocumentData,
): FotoTablero | null {
  const estado = data.estado
  if (!esEstadoDeFotoWhatsApp(estado)) return null
  const sucursal = esSucursalDeCaja(data.sucursal) ? data.sucursal : null
  return {
    id,
    nombrePerfil:
      typeof data.nombrePerfil === 'string' ? data.nombrePerfil : '',
    telefono: typeof data.telefono === 'string' ? data.telefono : '',
    timestampUnix:
      typeof data.timestampUnix === 'number' ? data.timestampUnix : 0,
    sucursal,
    estado,
    procesada: data.procesada === true,
    mimeType: typeof data.mimeType === 'string' ? data.mimeType : 'image/jpeg',
    phoneNumberId:
      typeof data.phoneNumberId === 'string' ? data.phoneNumberId : '',
  }
}

export async function listarFotosWhatsApp(
  identidad: Identidad,
  filtro: { sucursal?: string; sinTienda?: boolean },
): Promise<FotoTablero[]> {
  const actor = await exigirActorDeCaja(identidad)
  let consulta = bd()
    .collection(COLECCIONES.whatsappFotos)
    .orderBy('timestampUnix', 'desc')
    .limit(300)
  if (identidad.rol === 'cajero') {
    consulta = bd()
      .collection(COLECCIONES.whatsappFotos)
      .where('sucursal', '==', actor.sucursal)
      .orderBy('timestampUnix', 'desc')
      .limit(300)
  } else if (filtro.sinTienda === true) {
    consulta = bd()
      .collection(COLECCIONES.whatsappFotos)
      .where('sucursal', '==', null)
      .orderBy('timestampUnix', 'desc')
      .limit(300)
  } else if (filtro.sucursal === 'lampa' || filtro.sucursal === 'paruro') {
    consulta = bd()
      .collection(COLECCIONES.whatsappFotos)
      .where('sucursal', '==', filtro.sucursal)
      .orderBy('timestampUnix', 'desc')
      .limit(300)
  }
  const snap = await consulta.get()
  const fotos: FotoTablero[] = []
  for (const doc of snap.docs) {
    if (doc.get('quitada') === true) continue
    const foto = fotoDesdeDoc(doc.id, doc.data())
    if (foto === null) continue
    if (
      !cajeroVeFoto({
        rol: identidad.rol,
        sucursalCajero: actor.sucursal,
        sucursalFoto: foto.sucursal,
      })
    ) {
      continue
    }
    fotos.push(foto)
  }
  return fotos
}

export async function marcarFotoWhatsApp(
  identidad: Identidad,
  fotoId: string,
  estado: EstadoDeFotoWhatsApp,
): Promise<void> {
  if (identidad.rol === 'jefe') fallar('rol_insuficiente')
  const actor = await exigirActorDeCaja(identidad)
  const ref = bd().collection(COLECCIONES.whatsappFotos).doc(fotoId)
  const snap = await ref.get()
  if (!snap.exists) fallar('no_encontrado', { recurso: 'foto' })
  const sucursal = esSucursalDeCaja(snap.get('sucursal'))
    ? snap.get('sucursal')
    : null
  if (
    !cajeroVeFoto({
      rol: identidad.rol,
      sucursalCajero: actor.sucursal,
      sucursalFoto: sucursal,
    })
  ) {
    fallar('rol_insuficiente')
  }
  if (snap.get('procesada') === true) {
    fallar('peticion_invalida', { campo: 'procesada' })
  }
  if (snap.get('quitada') === true) {
    fallar('peticion_invalida', { campo: 'quitada' })
  }
  await ref.update({ estado })
}

export async function quitarFotoWhatsApp(
  identidad: Identidad,
  fotoId: string,
): Promise<void> {
  if (identidad.rol === 'jefe') fallar('rol_insuficiente')
  const actor = await exigirActorDeCaja(identidad)
  const ref = bd().collection(COLECCIONES.whatsappFotos).doc(fotoId)
  const snap = await ref.get()
  if (!snap.exists) fallar('no_encontrado', { recurso: 'foto' })
  const sucursal = esSucursalDeCaja(snap.get('sucursal'))
    ? snap.get('sucursal')
    : null
  if (
    !cajeroVeFoto({
      rol: identidad.rol,
      sucursalCajero: actor.sucursal,
      sucursalFoto: sucursal,
    })
  ) {
    fallar('rol_insuficiente')
  }
  if (snap.get('quitada') === true) return
  if (snap.get('procesada') === true) {
    fallar('peticion_invalida', { campo: 'procesada' })
  }
  await ref.update({ quitada: true })
}

export async function leerImagenFotoWhatsApp(
  identidad: Identidad,
  fotoId: string,
): Promise<{ mimeType: string; base64: string }> {
  const actor = await exigirActorDeCaja(identidad)
  const snap = await bd()
    .collection(COLECCIONES.whatsappFotos)
    .doc(fotoId)
    .get()
  if (!snap.exists) fallar('no_encontrado', { recurso: 'foto' })
  const sucursal = esSucursalDeCaja(snap.get('sucursal'))
    ? snap.get('sucursal')
    : null
  if (
    !cajeroVeFoto({
      rol: identidad.rol,
      sucursalCajero: actor.sucursal,
      sucursalFoto: sucursal,
    })
  ) {
    fallar('rol_insuficiente')
  }
  const medio = await leerMedioWhatsApp({
    documentoId: fotoId,
    almacen: snap.get('almacen'),
    ruta: snap.get('ruta'),
    mimeType: snap.get('mimeType'),
  })
  if (medio === null) fallar('no_encontrado', { recurso: 'imagen' })
  return {
    mimeType: medio.mimeType,
    base64: medio.bytes.toString('base64'),
  }
}
