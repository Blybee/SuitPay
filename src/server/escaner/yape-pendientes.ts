import { Timestamp } from 'firebase-admin/firestore'
import type { DocumentReference } from 'firebase-admin/firestore'
import { bd } from '../firebase/admin.ts'
import { fallar } from '../errores.ts'
import { limaDateString } from '../../domain/escaner/fecha-lima.ts'
import {
  amountsEqual,
  closePendingStatus,
  decideCreatePending,
  dropCandidate,
  mergeCandidates,
  notificationInPendingWindow,
  paymentCommitForLink,
  publicCandidate,
  unreferencedNotificationIds,
  YAPE_PENDING_TTL_MS,
} from '../../domain/escaner/yape-match.ts'
import type { YapeCandidate } from '../../domain/escaner/yape-match.ts'
import { buildOcrVerificationPatch } from '../../domain/escaner/pago-yape.ts'
import {
  normalizeAmount,
  parsePeruvianNumber,
} from '../../domain/escaner/yape-parse.ts'
import {
  candidateFromNotification,
  mapNotification,
  mapPending,
  notifCol,
  paymentCol,
  paymentWrite,
  pendingCol,
  readOpenPendings,
  readRecentNotifications,
  notificationsForCreate,
} from './yape-repo.ts'
import { puedeGestionarPendiente } from './actor.ts'
import type { ActorDeCaja } from './actor.ts'

export function leerMonto(valor: unknown): number {
  const amount =
    typeof valor === 'number'
      ? normalizeAmount(valor)
      : typeof valor === 'string'
        ? parsePeruvianNumber(valor)
        : null
  if (amount == null) fallar('peticion_invalida', { campo: 'amount' })
  return amount
}

export function leerId(valor: unknown): string {
  if (typeof valor !== 'string' || valor.trim().length === 0 || valor.length > 200) {
    fallar('peticion_invalida', { campo: 'id' })
  }
  return valor.trim()
}

function rawTextOf(snapText?: {
  title?: unknown
  text?: unknown
  bigText?: unknown
}): string {
  return [snapText?.title, snapText?.text, snapText?.bigText]
    .filter((part): part is string => typeof part === 'string' && part.length > 0)
    .join('\n')
}

export interface OpenYapePendingInput {
  amount: number
  sucursal: 'lampa' | 'paruro'
  userId: string
  nowMs: number
  origin: 'amount' | 'ocr'
  linkedPaymentId: string | null
  ocrTransactionCode: string | null
  pendingRef?: DocumentReference
  seedPayment?: {
    ref: DocumentReference
    data: Record<string, unknown>
  }
}

export async function openYapePending(input: OpenYapePendingInput): Promise<{
  id: string
  status: 'waiting' | 'doubt' | 'matched'
  expiresAt: number
  candidates: YapeCandidate[]
  dailyPaymentId: string | null
}> {
  const nowMs = input.nowMs
  const amount = input.amount
  const pendingRef = input.pendingRef ?? pendingCol().doc()
  const expiresAt = Timestamp.fromMillis(nowMs + YAPE_PENDING_TTL_MS)
  const linkedPaymentId = input.linkedPaymentId

  const outcome = await bd().runTransaction(async (tx) => {
    if (input.seedPayment) {
      const existingPayment = await tx.get(input.seedPayment.ref)
      if (existingPayment.exists) {
        const error = new Error('ALREADY_EXISTS')
        throw Object.assign(error, { code: 6 })
      }
    }

    const openPendings = await readOpenPendings(tx, amount, nowMs)
    const recent = notificationsForCreate(
      await readRecentNotifications(tx, amount, nowMs),
      nowMs,
    )
    const decision = decideCreatePending({
      otherPendings: openPendings,
      notifications: recent.map((notification) => ({
        id: notification.id,
        matchStatus: notification.matchStatus === 'duda' ? 'duda' : 'libre',
      })),
    })

    const base = {
      amount,
      sucursal: input.sucursal,
      userId: input.userId,
      dayKey: limaDateString(nowMs),
      createdAt: Timestamp.fromMillis(nowMs),
      expiresAt,
      origin: input.origin,
      dailyPaymentId: linkedPaymentId,
      ocrTransactionCode: input.ocrTransactionCode,
    }

    const writeSeed = (extra?: Record<string, unknown>) => {
      if (!input.seedPayment) return
      tx.create(
        input.seedPayment.ref,
        extra ? { ...input.seedPayment.data, ...extra } : input.seedPayment.data,
      )
    }

    if (decision.action === 'matched') {
      const notification = recent.find(
        (item) => item.id === decision.notificationId,
      )
      if (
        !notification ||
        notification.matchStatus !== 'libre' ||
        notification.amount == null
      ) {
        writeSeed()
        tx.set(pendingRef, { ...base, status: 'waiting', candidates: [] })
        return {
          status: 'waiting' as const,
          candidates: [] as YapeCandidate[],
          dailyPaymentId: linkedPaymentId,
        }
      }
      const notifSnap = await tx.get(notification.ref)
      const commit = paymentCommitForLink(linkedPaymentId)
      let dailyPaymentId: string
      if (commit.kind === 'update') {
        const patch = buildOcrVerificationPatch({
          existingTransactionCode: input.ocrTransactionCode,
          payerName: notification.payerName,
          securityCode: notification.securityCode,
          notificationId: notification.id,
        })
        if (input.seedPayment && input.seedPayment.ref.id === commit.id) {
          writeSeed(patch)
        } else {
          tx.update(paymentCol().doc(commit.id), patch)
        }
        dailyPaymentId = commit.id
      } else {
        const payRef = paymentCol().doc()
        tx.set(
          payRef,
          paymentWrite({
            amount,
            sucursal: input.sucursal,
            userId: input.userId,
            payerName: notification.payerName,
            securityCode: notification.securityCode,
            wallet: notification.wallet,
            notificationId: notification.id,
            postTimeMs: notification.postTime,
            rawText: rawTextOf({
              title: notifSnap.get('title'),
              text: notifSnap.get('text'),
              bigText: notifSnap.get('bigText'),
            }),
            nowMs,
          }),
        )
        dailyPaymentId = payRef.id
      }
      tx.update(notification.ref, {
        matchStatus: 'vinculada',
        dailyPaymentId,
        pendingId: pendingRef.id,
      })
      tx.set(pendingRef, {
        ...base,
        dailyPaymentId,
        status: 'matched',
        matchedNotificationId: notification.id,
        candidates: [],
      })
      return {
        status: 'matched' as const,
        candidates: [] as YapeCandidate[],
        dailyPaymentId,
      }
    }

    if (decision.action === 'doubt') {
      const chosen = recent.filter((notification) =>
        decision.notificationIds.includes(notification.id),
      )
      const candidates = mergeCandidates(
        [],
        chosen
          .map((notification) => candidateFromNotification(notification))
          .filter((candidate): candidate is YapeCandidate => candidate != null),
      )
      writeSeed()
      tx.set(pendingRef, { ...base, status: 'doubt', candidates })
      for (const pending of openPendings) {
        if (!decision.pendingIdsToDoubt.includes(pending.id)) continue
        tx.update(pending.ref, {
          status: 'doubt',
          candidates: mergeCandidates(pending.candidates, candidates),
        })
      }
      for (const notification of chosen) {
        if (notification.matchStatus === 'libre') {
          tx.update(notification.ref, { matchStatus: 'duda' })
        }
      }
      return {
        status: 'doubt' as const,
        candidates,
        dailyPaymentId: linkedPaymentId,
      }
    }

    writeSeed()
    tx.set(pendingRef, { ...base, status: 'waiting', candidates: [] })
    return {
      status: 'waiting' as const,
      candidates: [] as YapeCandidate[],
      dailyPaymentId: linkedPaymentId,
    }
  })

  return {
    id: pendingRef.id,
    status: outcome.status,
    expiresAt: nowMs + YAPE_PENDING_TTL_MS,
    candidates: outcome.candidates,
    dailyPaymentId: outcome.dailyPaymentId,
  }
}

export async function crearYapePendiente(
  actor: ActorDeCaja,
  amountRaw: unknown,
) {
  const amount = leerMonto(amountRaw)
  const nowMs = Date.now()
  const outcome = await openYapePending({
    amount,
    sucursal: actor.sucursal,
    userId: actor.uid,
    nowMs,
    origin: 'amount',
    linkedPaymentId: null,
    ocrTransactionCode: null,
  })
  return {
    id: outcome.id,
    status: outcome.status,
    expiresAt: outcome.expiresAt,
    candidates: outcome.candidates.map(publicCandidate),
    dailyPaymentId: outcome.dailyPaymentId,
    serverNow: nowMs,
  }
}

export async function cancelarYapePendiente(
  actor: ActorDeCaja,
  pendingIdRaw: unknown,
) {
  const pendingId = leerId(pendingIdRaw)
  const nowMs = Date.now()

  const status = await bd().runTransaction(async (tx) => {
    const pendingSnap = await tx.get(pendingCol().doc(pendingId))
    const pending = mapPending(pendingSnap)
    if (!pending) fallar('no_encontrado', { recurso: 'yape_pending' })
    if (!puedeGestionarPendiente(actor, pending)) {
      fallar('rol_insuficiente')
    }
    if (pending.status !== 'waiting' && pending.status !== 'doubt') {
      fallar('peticion_invalida', { campo: 'status' })
    }

    const others = (await readOpenPendings(tx, pending.amount, nowMs)).filter(
      (item) => item.id !== pending.id,
    )
    const releaseIds = unreferencedNotificationIds(
      pending.candidates.map((candidate) => candidate.id),
      others,
    )
    const releaseSnaps = []
    for (const id of releaseIds) {
      releaseSnaps.push(await tx.get(notifCol().doc(id)))
    }

    const nextStatus = closePendingStatus(nowMs, pending.expiresAtMs)
    tx.update(pending.ref, { status: nextStatus, candidates: [] })
    for (const snap of releaseSnaps) {
      if (snap.exists && snap.get('matchStatus') === 'duda') {
        tx.update(snap.ref, { matchStatus: 'libre' })
      }
    }
    return nextStatus
  })

  return { id: pendingId, status, serverNow: nowMs }
}

export async function resolverYapeDuda(
  actor: ActorDeCaja,
  pendingIdRaw: unknown,
  notificationIdRaw: unknown,
) {
  const pendingId = leerId(pendingIdRaw)
  const notificationId = leerId(notificationIdRaw)
  const nowMs = Date.now()

  const dailyPaymentId = await bd().runTransaction(async (tx) => {
    const pendingSnap = await tx.get(pendingCol().doc(pendingId))
    const notifSnap = await tx.get(notifCol().doc(notificationId))
    const pending = mapPending(pendingSnap)
    const notification = mapNotification(notifSnap)
    if (!pending) fallar('no_encontrado', { recurso: 'yape_pending' })
    if (!notification) fallar('no_encontrado', { recurso: 'yape_notification' })
    if (!puedeGestionarPendiente(actor, pending)) fallar('rol_insuficiente')
    if (pending.status !== 'waiting' && pending.status !== 'doubt') {
      fallar('peticion_invalida', { campo: 'status' })
    }
    if (pending.expiresAtMs <= nowMs) {
      fallar('peticion_invalida', { campo: 'expiresAt' })
    }
    if (notification.matchStatus === 'vinculada') {
      fallar('peticion_invalida', { campo: 'matchStatus' })
    }
    if (
      notification.amount == null ||
      !amountsEqual(notification.amount, pending.amount)
    ) {
      fallar('peticion_invalida', { campo: 'amount' })
    }
    if (!notificationInPendingWindow(pending, notification.postTime)) {
      fallar('peticion_invalida', { campo: 'postTime' })
    }
    if (
      pending.candidates.length > 0 &&
      !pending.candidates.some((candidate) => candidate.id === notification.id)
    ) {
      fallar('peticion_invalida', { campo: 'candidates' })
    }

    const others = (await readOpenPendings(tx, pending.amount, nowMs)).filter(
      (item) => item.id !== pending.id,
    )
    const commit = paymentCommitForLink(pending.dailyPaymentId)
    let idCobro: string
    if (commit.kind === 'update') {
      const paySnap = await tx.get(paymentCol().doc(commit.id))
      const existingCode =
        paySnap.exists && typeof paySnap.get('transactionCode') === 'string'
          ? paySnap.get('transactionCode')
          : pending.ocrTransactionCode
      tx.update(
        paymentCol().doc(commit.id),
        buildOcrVerificationPatch({
          existingTransactionCode: existingCode,
          payerName: notification.payerName,
          securityCode: notification.securityCode,
          notificationId: notification.id,
        }),
      )
      idCobro = commit.id
    } else {
      const payRef = paymentCol().doc()
      tx.set(
        payRef,
        paymentWrite({
          amount: pending.amount,
          sucursal: pending.sucursal,
          userId: pending.userId,
          payerName: notification.payerName,
          securityCode: notification.securityCode,
          wallet: notification.wallet,
          notificationId: notification.id,
          postTimeMs: notification.postTime,
          rawText: [
            notifSnap.get('title'),
            notifSnap.get('text'),
            notifSnap.get('bigText'),
          ]
            .filter((part) => typeof part === 'string' && part.length > 0)
            .join('\n'),
          nowMs,
        }),
      )
      idCobro = payRef.id
    }
    tx.update(notification.ref, {
      matchStatus: 'vinculada',
      dailyPaymentId: idCobro,
      pendingId: pending.id,
    })
    tx.update(pending.ref, {
      status: 'matched',
      matchedNotificationId: notification.id,
      candidates: [],
    })
    for (const other of others) {
      const next = dropCandidate(other.candidates, notification.id)
      tx.update(other.ref, {
        candidates: next,
        status: next.length === 0 ? 'waiting' : 'doubt',
      })
    }
    return idCobro
  })

  return {
    pendingId,
    notificationId,
    dailyPaymentId,
    status: 'matched' as const,
    serverNow: nowMs,
  }
}
