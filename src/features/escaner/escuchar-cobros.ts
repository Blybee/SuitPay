import {
  collection,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore'
import { obtenerBaseDeDatos } from '../../infra/firebase/cliente.ts'
import { porcentajeDeConfianza } from '../../domain/escaner/confianza.ts'

export interface CobroDelDia {
  readonly id: string
  readonly amount: number
  readonly paymentMethod: string
  readonly transactionCode: string
  readonly paymentTime: string
  readonly paymentDate: string
  readonly imageUrl: string
  readonly sucursal?: 'lampa' | 'paruro'
  readonly source?: string
  readonly destinatario?: string
  readonly destinatarioIdentificado?: boolean
  readonly manualVerified?: boolean
  readonly yapeVerification?: string
  readonly payerName?: string
  readonly yapePendingId?: string
  readonly confidence: number
}

export function escucharCobros(entrada: {
  readonly fechas: readonly string[]
  readonly sucursal?: 'lampa' | 'paruro'
  readonly onDatos: (cobros: CobroDelDia[]) => void
  readonly onError: (error: unknown) => void
}): () => void {
  const base = collection(obtenerBaseDeDatos(), 'daily_payments')
  const restricciones = [
    where('paymentDate', 'in', [...entrada.fechas]),
    orderBy('createdAt', 'desc'),
  ]
  const consulta =
    entrada.sucursal === undefined
      ? query(base, ...restricciones)
      : query(base, where('sucursal', '==', entrada.sucursal), ...restricciones)

  return onSnapshot(
    consulta,
    (snap) => {
      const cobros = snap.docs.map((doc) => {
        const datos = doc.data()
        return {
          id: doc.id,
          amount: typeof datos.amount === 'number' ? datos.amount : 0,
          paymentMethod:
            typeof datos.paymentMethod === 'string' ? datos.paymentMethod : 'other',
          transactionCode:
            typeof datos.transactionCode === 'string' ? datos.transactionCode : '',
          paymentTime:
            typeof datos.paymentTime === 'string' ? datos.paymentTime : '',
          paymentDate:
            typeof datos.paymentDate === 'string' ? datos.paymentDate : '',
          imageUrl: typeof datos.imageUrl === 'string' ? datos.imageUrl : '',
          sucursal:
            datos.sucursal === 'lampa' || datos.sucursal === 'paruro'
              ? datos.sucursal
              : undefined,
          source: typeof datos.source === 'string' ? datos.source : undefined,
          destinatario:
            typeof datos.destinatario === 'string' ? datos.destinatario : undefined,
          destinatarioIdentificado: datos.destinatarioIdentificado === true,
          manualVerified: datos.manualVerified === true,
          yapeVerification:
            typeof datos.yapeVerification === 'string'
              ? datos.yapeVerification
              : undefined,
          payerName:
            typeof datos.payerName === 'string' ? datos.payerName : undefined,
          yapePendingId:
            typeof datos.yapePendingId === 'string'
              ? datos.yapePendingId
              : undefined,
          confidence: porcentajeDeConfianza(
            typeof datos.confidence === 'number' ? datos.confidence : 0,
          ),
        } satisfies CobroDelDia
      })
      entrada.onDatos(cobros)
    },
    entrada.onError,
  )
}

export function fechaLimaHoy(ahora = new Date()): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(ahora)
  const valor = (tipo: string) =>
    partes.find((parte) => parte.type === tipo)?.value ?? ''
  return `${valor('year')}-${valor('month')}-${valor('day')}`
}
