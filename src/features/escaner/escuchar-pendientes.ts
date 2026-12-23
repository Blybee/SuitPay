import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore'
import { obtenerBaseDeDatos } from '../../infra/firebase/cliente.ts'

export interface PendienteYape {
  readonly id: string
  readonly amount: number
  readonly status: string
  readonly origin: string
  readonly candidates: readonly {
    readonly id: string
    readonly payerName: string | null
    readonly securityCode: string | null
    readonly amount: number
  }[]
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
                  },
                ]
              })
            : []
          return {
            id: doc.id,
            amount: typeof datos.amount === 'number' ? datos.amount : 0,
            status: typeof datos.status === 'string' ? datos.status : '',
            origin: typeof datos.origin === 'string' ? datos.origin : 'amount',
            candidates,
          }
        }),
      )
    },
    entrada.onError,
  )
}
