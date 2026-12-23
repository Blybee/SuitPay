import {
  bd,
  COLECCIONES,
  storage,
  storageBucketDelEntorno,
} from '../firebase/admin.ts'

/**
 * El escáner guarda las fotos en Firebase Storage (`scanner/`, `scanner-ai/`,
 * `scanner-salo/`). Aquí se reutiliza el mismo producto: Admin SDK escribe
 * `whatsapp/{sucursal|sin-tienda}/{id}`.
 *
 * El proyecto de la empresa está en plan Spark, donde Storage no está
 * disponible (hace falta Blaze). Si el bucket no responde, los bytes van a
 * Firestore en `whatsapp_medios/{id}` partidos en trozos de 700 KiB, por el
 * tope de 1 MiB por documento. El tablero lee por la función de servidor,
 * no con una URL pública.
 */

const TOPE_TROZO = 700 * 1024

export interface MedioGuardado {
  readonly almacen: 'storage' | 'firestore'
  readonly ruta: string
  readonly mimeType: string
}

function extensionDe(mimeType: string): string {
  if (mimeType === 'image/png') return 'png'
  if (mimeType === 'image/webp') return 'webp'
  if (mimeType === 'application/pdf') return 'pdf'
  return 'jpg'
}

export function rutaDeFotoWhatsApp(
  sucursal: 'lampa' | 'paruro' | null,
  documentoId: string,
  mimeType: string,
): string {
  const carpeta = sucursal ?? 'sin-tienda'
  return `whatsapp/${carpeta}/${documentoId}.${extensionDe(mimeType)}`
}

async function guardarEnStorage(
  ruta: string,
  bytes: Buffer,
  mimeType: string,
): Promise<boolean> {
  const bucketName = storageBucketDelEntorno()
  if (!bucketName) return false // pragma: allowlist secret
  try {
    const archivo = storage().bucket(bucketName).file(ruta)
    await archivo.save(bytes, {
      contentType: mimeType,
      resumable: false, // pragma: allowlist secret
      metadata: { contentType: mimeType },
    })
    return true
  } catch (error) {
    console.warn(
      '[SuitPay] Storage no disponible para foto WhatsApp; se usa Firestore.',
      error instanceof Error ? error.message : 'error',
    )
    return false // pragma: allowlist secret
  }
}

async function guardarEnFirestore(
  documentoId: string,
  bytes: Buffer,
  mimeType: string,
): Promise<void> {
  const col = bd().collection(COLECCIONES.whatsappMedios).doc(documentoId)
  const trozos = Math.ceil(bytes.length / TOPE_TROZO) || 1
  await col.set({
    mimeType,
    bytes: bytes.length,
    trozos,
  })
  for (let i = 0; i < trozos; i += 1) {
    const parte = bytes.subarray(i * TOPE_TROZO, (i + 1) * TOPE_TROZO)
    await col
      .collection('trozos')
      .doc(String(i))
      .set({
        i,
        data: parte.toString('base64'),
      })
  }
}

export async function guardarMedioWhatsApp(entrada: {
  readonly documentoId: string
  readonly sucursal: 'lampa' | 'paruro' | null
  readonly bytes: Buffer
  readonly mimeType: string
}): Promise<MedioGuardado> {
  const ruta = rutaDeFotoWhatsApp(
    entrada.sucursal,
    entrada.documentoId,
    entrada.mimeType,
  )
  const enStorage = await guardarEnStorage(
    ruta,
    entrada.bytes,
    entrada.mimeType,
  )
  if (enStorage) {
    return { almacen: 'storage', ruta, mimeType: entrada.mimeType }
  }
  await guardarEnFirestore(entrada.documentoId, entrada.bytes, entrada.mimeType)
  return {
    almacen: 'firestore',
    ruta: `${COLECCIONES.whatsappMedios}/${entrada.documentoId}`,
    mimeType: entrada.mimeType,
  }
}

export async function leerMedioWhatsApp(entrada: {
  readonly documentoId: string
  readonly almacen: unknown
  readonly ruta: unknown
  readonly mimeType: unknown
}): Promise<{ bytes: Buffer; mimeType: string } | null> {
  const mimeType =
    typeof entrada.mimeType === 'string' && entrada.mimeType !== ''
      ? entrada.mimeType
      : 'image/jpeg'
  if (entrada.almacen === 'storage' && typeof entrada.ruta === 'string') {
    const bucketName = storageBucketDelEntorno()
    if (!bucketName) return null
    const archivo = storage().bucket(bucketName).file(entrada.ruta)
    const [existe] = await archivo.exists()
    if (!existe) return null
    const [bytes] = await archivo.download()
    return { bytes, mimeType }
  }
  const snap = await bd()
    .collection(COLECCIONES.whatsappMedios)
    .doc(entrada.documentoId)
    .get()
  if (!snap.exists) return null
  const trozos = snap.get('trozos')
  const n = typeof trozos === 'number' ? trozos : Number(trozos)
  if (!Number.isFinite(n) || n < 1) return null
  const partes: Buffer[] = []
  for (let i = 0; i < n; i += 1) {
    const trozo = await bd()
      .collection(COLECCIONES.whatsappMedios)
      .doc(entrada.documentoId)
      .collection('trozos')
      .doc(String(i))
      .get()
    const data = trozo.get('data')
    if (typeof data !== 'string') return null
    partes.push(Buffer.from(data, 'base64'))
  }
  return {
    bytes: Buffer.concat(partes),
    mimeType:
      typeof snap.get('mimeType') === 'string'
        ? snap.get('mimeType')
        : mimeType,
  }
}
