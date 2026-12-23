import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import type {
  DocumentReference,
  DocumentSnapshot,
  Query,
  Transaction,
} from 'firebase-admin/firestore'
import { bd, COLECCIONES } from '../firebase/admin.ts'
import {
  amountsEqual,
  notificationInCreateWindow,
  notificationInPendingWindow,
  YAPE_LOOKBACK_MS,
} from '../../domain/escaner/yape-match.ts'
import type {
  YapeCandidate,
  YapeWallet,
} from '../../domain/escaner/yape-match.ts'
import { buildYapeDailyPaymentData } from '../../domain/escaner/pago-yape.ts'
import type { YapeDailyPaymentInput } from '../../domain/escaner/pago-yape.ts'

export const pendingCol = () => bd().collection(COLECCIONES.yapePendientes)
export const notifCol = () => bd().collection(COLECCIONES.yapeNotificaciones)
export const deviceCol = () => bd().collection(COLECCIONES.yapeDispositivos)
export const paymentCol = () => bd().collection(COLECCIONES.cobrosDelDia)

export type OpenStatus = 'waiting' | 'doubt'
export type NotifMatchStatus = 'libre' | 'vinculada' | 'duda'

export interface PendingRecord {
  id: string
  ref: DocumentReference
  amount: number
  sucursal: 'lampa' | 'paruro'
  userId: string
  status: string
  createdAtMs: number
  expiresAtMs: number
  candidates: YapeCandidate[]
  dailyPaymentId: string | null
  origin: 'ocr' | 'amount'
  ocrTransactionCode: string | null
}

export interface NotificationRecord {
  id: string
  ref: DocumentReference
  amount: number | null
  matchStatus: NotifMatchStatus
  postTime: number
  payerName: string | null
  securityCode: string | null
  wallet: YapeWallet
  direction: string
  eligible: boolean
  dailyPaymentId: string | null
}

function toMillis(value: unknown): number {
  if (
    value &&
    typeof (value as { toMillis?: () => number }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis()
  }
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

export function asCandidates(value: unknown): YapeCandidate[] {
  if (!Array.isArray(value)) return []
  const candidates: YapeCandidate[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    if (typeof row.id !== 'string') continue
    const amount = typeof row.amount === 'number' ? row.amount : null
    const postTime = typeof row.postTime === 'number' ? row.postTime : null
    if (amount == null || postTime == null) continue
    candidates.push({
      id: row.id,
      amount,
      postTime,
      payerName: typeof row.payerName === 'string' ? row.payerName : null,
      securityCode:
        typeof row.securityCode === 'string' ? row.securityCode : null,
      wallet: row.wallet === 'bbva' ? 'bbva' : 'yape',
    })
  }
  return candidates
}

export function mapPending(snap: DocumentSnapshot): PendingRecord | null {
  if (!snap.exists) return null
  const sucursal = snap.get('sucursal')
  return {
    id: snap.id,
    ref: snap.ref,
    amount: typeof snap.get('amount') === 'number' ? snap.get('amount') : 0,
    sucursal: sucursal === 'paruro' ? 'paruro' : 'lampa',
    userId: typeof snap.get('userId') === 'string' ? snap.get('userId') : '',
    status: typeof snap.get('status') === 'string' ? snap.get('status') : '',
    createdAtMs: toMillis(snap.get('createdAt')),
    expiresAtMs: toMillis(snap.get('expiresAt')),
    candidates: asCandidates(snap.get('candidates')),
    dailyPaymentId:
      typeof snap.get('dailyPaymentId') === 'string'
        ? snap.get('dailyPaymentId')
        : null,
    origin: snap.get('origin') === 'ocr' ? 'ocr' : 'amount',
    ocrTransactionCode:
      typeof snap.get('ocrTransactionCode') === 'string'
        ? snap.get('ocrTransactionCode')
        : null,
  }
}

export function mapNotification(
  snap: DocumentSnapshot,
): NotificationRecord | null {
  if (!snap.exists) return null
  const matchStatus = snap.get('matchStatus')
  const amount = snap.get('amount')
  const parsed = snap.get('parsed') as
    | { payerName?: unknown; securityCode?: unknown }
    | undefined
  return {
    id: snap.id,
    ref: snap.ref,
    amount: typeof amount === 'number' ? amount : null,
    matchStatus:
      matchStatus === 'vinculada' || matchStatus === 'duda'
        ? matchStatus
        : 'libre',
    postTime: typeof snap.get('postTime') === 'number' ? snap.get('postTime') : 0,
    payerName: typeof parsed?.payerName === 'string' ? parsed.payerName : null,
    securityCode:
      typeof parsed?.securityCode === 'string' ? parsed.securityCode : null,
    wallet: snap.get('wallet') === 'bbva' ? 'bbva' : 'yape',
    direction:
      typeof snap.get('direction') === 'string'
        ? snap.get('direction')
        : 'unknown',
    eligible: snap.get('eligible') === true,
    dailyPaymentId:
      typeof snap.get('dailyPaymentId') === 'string'
        ? snap.get('dailyPaymentId')
        : null,
  }
}

export function openPendingQuery(
  status: OpenStatus,
  amount: number,
  nowMs: number,
): Query {
  return pendingCol()
    .where('status', '==', status)
    .where('amount', '==', amount)
    .where('expiresAt', '>', Timestamp.fromMillis(nowMs))
}

export function recentEligibleQuery(amount: number, sinceMs: number): Query {
  return notifCol()
    .where('eligible', '==', true)
    .where('amount', '==', amount)
    .where('postTime', '>=', sinceMs)
}

export async function readOpenPendings(
  tx: Transaction,
  amount: number,
  nowMs: number,
): Promise<PendingRecord[]> {
  const waitingSnap = await tx.get(openPendingQuery('waiting', amount, nowMs))
  const doubtSnap = await tx.get(openPendingQuery('doubt', amount, nowMs))
  const records: PendingRecord[] = []
  for (const doc of waitingSnap.docs) {
    const mapped = mapPending(doc)
    if (mapped) records.push(mapped)
  }
  for (const doc of doubtSnap.docs) {
    const mapped = mapPending(doc)
    if (mapped) records.push(mapped)
  }
  return records
}

export async function readRecentNotifications(
  tx: Transaction,
  amount: number,
  nowMs: number,
): Promise<NotificationRecord[]> {
  const snap = await tx.get(
    recentEligibleQuery(amount, nowMs - YAPE_LOOKBACK_MS),
  )
  const records: NotificationRecord[] = []
  for (const doc of snap.docs) {
    const mapped = mapNotification(doc)
    if (mapped) records.push(mapped)
  }
  return records
}

export function pendingsForNotification(
  pendings: PendingRecord[],
  amount: number,
  postTimeMs: number,
  nowMs: number,
): PendingRecord[] {
  return pendings.filter(
    (pending) =>
      (pending.status === 'waiting' || pending.status === 'doubt') &&
      amountsEqual(pending.amount, amount) &&
      pending.expiresAtMs > nowMs &&
      notificationInPendingWindow(pending, postTimeMs),
  )
}

export function notificationsForCreate(
  notifications: NotificationRecord[],
  nowMs: number,
): NotificationRecord[] {
  return notifications.filter(
    (notification) =>
      notification.direction !== 'outgoing' &&
      (notification.matchStatus === 'libre' ||
        notification.matchStatus === 'duda') &&
      notification.amount != null &&
      notificationInCreateWindow(notification.postTime, nowMs),
  )
}

export function collisionNotifications(
  notifications: NotificationRecord[],
  pendings: PendingRecord[],
  exceptId: string,
): NotificationRecord[] {
  return notifications.filter(
    (notification) =>
      notification.id !== exceptId &&
      (notification.matchStatus === 'libre' ||
        notification.matchStatus === 'duda') &&
      pendings.some((pending) =>
        notificationInPendingWindow(pending, notification.postTime),
      ),
  )
}

/** Cobro persistente: sin expiresAt. */
export function paymentWrite(
  input: YapeDailyPaymentInput,
): Record<string, unknown> {
  return {
    ...buildYapeDailyPaymentData(input),
    createdAt: FieldValue.serverTimestamp(),
  }
}

export function candidateFromNotification(
  notification: NotificationRecord,
): YapeCandidate | null {
  if (notification.amount == null) return null
  return {
    id: notification.id,
    amount: notification.amount,
    payerName: notification.payerName,
    securityCode: notification.securityCode,
    postTime: notification.postTime,
    wallet: notification.wallet === 'bbva' ? 'bbva' : 'yape',
  }
}
