import {
  collection,
  onSnapshot,
  query,
  Timestamp,
  where,
} from 'firebase/firestore'
import { obtenerBaseDeDatos } from '../../infra/firebase/cliente.ts'

export interface CandidatoYape {
  readonly id: string
  readonly payerName: string | null
  readonly securityCode: string | null
  readonly amount: number
  readonly postTime: number
  readonly wallet: 'yape' | 'bbva'
}

export interface PendienteYape {
  readonly id: string
  readonly amount: number
  readonly status: string
  readonly origin: string
  readonly expiresAtMs: number
  readonly dailyPaymentId: string | null
  readonly candidates: readonly CandidatoYape[]
}

function millisDeMarca(valor: unknown): number {
  if (typeof valor === 'number' && Number.isFinite(valor)) return valor
  if (valor instanceof Timestamp) return valor.toMillis()
  return 0
}

export function escucharPendientesYape(entrada: {
  readonly sucursal: 'lampa' | 'paruro'
  readonly onDatos: (pendientes: PendienteYape[]) => void
  readonly onError: (error: unknown) => void
}): () => void {
  const consulta = query(
    collection(obtenerBaseDeDatos(), 'yape_pending'),
    where('sucursal', '==', entrada.sucursal),
    where('status', 'in', ['waiting', 'doubt']),
  )
  return onSnapshot(
    consulta,
    (snap) => {
      entrada.onDatos(
        snap.docs.map((doc) => {
          const datos = doc.data()
          const candidates = Array.isArray(datos.candidates)
            ? datos.candidates.flatMap((item: unknown) => {
                if (!item || typeof item !== 'object') return []
                const fila = item as Record<string, unknown>
                if (typeof fila.id !== 'string') return []
                return [
                  {
                    id: fila.id,
                    payerName:
                      typeof fila.payerName === 'string' ? fila.payerName : null,
                    securityCode:
                      typeof fila.securityCode === 'string'
                        ? fila.securityCode
                        : null,
                    amount: typeof fila.amount === 'number' ? fila.amount : 0,
                    postTime: millisDeMarca(fila.postTime),
                    wallet: fila.wallet === 'bbva' ? 'bbva' : 'yape',
                  } satisfies CandidatoYape,
                ]
              })
            : []
          return {
            id: doc.id,
            amount: typeof datos.amount === 'number' ? datos.amount : 0,
            status: typeof datos.status === 'string' ? datos.status : '',
            origin: typeof datos.origin === 'string' ? datos.origin : 'amount',
            expiresAtMs: millisDeMarca(datos.expiresAtMs ?? datos.expiresAt),
            dailyPaymentId:
              typeof datos.dailyPaymentId === 'string'
                ? datos.dailyPaymentId
                : null,
            candidates,
          }
        }),
      )
    },
    entrada.onError,
  )
}
