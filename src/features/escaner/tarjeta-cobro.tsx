import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  ClipboardCheck,
  CreditCard,
  HelpCircle,
  Smartphone,
  Trash2,
} from 'lucide-react'
import { limaTimeHm } from '../../domain/escaner/fecha-lima.ts'
import {
  presentacionDeCobro,
  restanteYape,
} from '../../domain/escaner/cierre-caja.ts'
import { porcentajeDeConfianza } from '../../domain/escaner/confianza.ts'
import type { CobroDelDia } from './escuchar-cobros.ts'
import type { PendienteYape } from './escuchar-pendientes.ts'

function etiquetaMetodo(method: string): string {
  const labels: Record<string, string> = {
    yape: 'Yape',
    plin: 'Plin',
    bcp: 'BCP',
    interbank: 'Interbank',
    bbva: 'BBVA',
    pos: 'POS',
    other: 'Otro',
  }
  return labels[method] || method.toUpperCase()
}

function IconoMetodo({ method }: { readonly method: string }) {
  if (method === 'yape' || method === 'plin') {
    return <Smartphone className="size-6 text-sello" aria-hidden />
  }
  if (method === 'pos') {
    return <CreditCard className="size-6 text-tinta" aria-hidden />
  }
  if (method === 'bcp' || method === 'interbank' || method === 'bbva') {
    return <Building2 className="size-6 text-tinta" aria-hidden />
  }
  return <HelpCircle className="size-6 text-desvaida" aria-hidden />
}

function lineaCandidato(
  candidato: PendienteYape['candidates'][number],
): string {
  const time = candidato.postTime ? limaTimeHm(candidato.postTime) : ''
  if (candidato.securityCode) {
    return time
      ? `Cód. ${candidato.securityCode} · ${time}`
      : `Cód. ${candidato.securityCode}`
  }
  const wallet = candidato.wallet === 'bbva' ? 'BBVA' : 'Yape'
  return time ? `${wallet} · ${time}` : wallet
}

export function TarjetaCobro({
  cobro,
  puedeBorrar,
  puedeVerificar,
  duda,
  ahoraMs,
  onBorrar,
  onVerificar,
  onVerFoto,
  onResolverDuda,
}: {
  readonly cobro: CobroDelDia
  readonly puedeBorrar: boolean
  readonly puedeVerificar: boolean
  readonly duda: PendienteYape | null
  readonly ahoraMs: number
  readonly onBorrar: () => void
  readonly onVerificar: () => void
  readonly onVerFoto: () => void
  readonly onResolverDuda: (notificationId: string) => void
}) {
  const verification = presentacionDeCobro(cobro.source)
  const ia = cobro.source === 'gemini'
  const mostrarDestinatario = ia || Boolean(cobro.destinatario)
  const identificado = cobro.destinatarioIdentificado === true // pragma: allowlist secret
  const manual = cobro.manualVerified === true // pragma: allowlist secret

  return (
    <article className="rounded-2xl bg-papel p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <IconoMetodo method={cobro.paymentMethod} />
          <span className="text-etiqueta font-semibold uppercase text-desvaida">
            {etiquetaMetodo(cobro.paymentMethod)}
          </span>
          {cobro.source === 'yape_notif' ? (
            <span className="rounded-full bg-mesa px-2 py-0.5 text-[10px] font-semibold text-tinta">
              {cobro.yapeVerification === 'confirmada'
                ? 'Último cobro'
                : 'Cobro'}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {verification === 'verified' ? (
            <span className="rounded-full bg-sello px-3 py-1 text-xs font-semibold text-papel">
              Verificado
            </span>
          ) : (
            <span className="rounded-full bg-mesa px-3 py-1 text-xs font-semibold text-desvaida">
              {porcentajeDeConfianza(cobro.confidence)}%
            </span>
          )}
          {puedeBorrar ? (
            <button
              type="button"
              onClick={onBorrar}
              className="rounded-lg p-2 text-aviso hover:bg-mesa"
              title="Eliminar pago"
              aria-label="Eliminar pago"
            >
              <Trash2 className="size-4" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onVerFoto}
            className="inline-flex items-center gap-1.5 text-left"
            disabled={!cobro.imageUrl}
          >
            <span className="text-2xl font-bold text-tinta">
              S/ {cobro.amount.toFixed(2)}
            </span>
            {verification === 'verified' ? (
              <BadgeCheck className="size-5 text-sello" aria-hidden />
            ) : null}
          </button>
          {cobro.source === 'yape_notif' && cobro.payerName ? (
            <p className="mt-1 truncate text-xs text-tinta">
              {cobro.payerName}
            </p>
          ) : null}
          {mostrarDestinatario ? (
            manual ? (
              <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-sello">
                <BadgeCheck className="size-3.5" aria-hidden />
                Verificado manualmente
              </p>
            ) : identificado ? (
              <p className="mt-1 truncate text-xs text-desvaida">
                {cobro.destinatario || 'Destinatario OK'}
              </p>
            ) : (
              <div className="mt-1 flex min-w-0 items-start gap-1.5">
                <p className="flex min-w-0 items-start gap-1 text-xs font-semibold text-aviso">
                  <AlertTriangle
                    className="mt-0.5 size-3.5 shrink-0"
                    aria-hidden
                  />
                  <span className="whitespace-normal">
                    Destinatario no identificado
                  </span>
                </p>
                {puedeVerificar ? (
                  <button
                    type="button"
                    onClick={onVerificar}
                    title="Marcar verificación manual"
                    aria-label="Verificación manual del destinatario"
                    className="shrink-0 rounded-md p-1 text-tinta hover:bg-mesa"
                  >
                    <ClipboardCheck className="size-4" />
                  </button>
                ) : null}
              </div>
            )
          ) : cobro.destinatario ? (
            <p className="mt-1 truncate text-xs text-desvaida">
              {cobro.destinatario}
            </p>
          ) : null}
          <p className="mt-1 text-xs text-desvaida">
            {cobro.transactionCode || 'N/A'}
          </p>
          {duda ? (
            <div className="mt-2">
              <p className="text-sm font-medium text-aviso">
                Duda: hay más de un aviso
              </p>
              <p className="mt-1 text-xs text-desvaida">
                Quedan {restanteYape(duda.expiresAtMs, ahoraMs)}
              </p>
              <ul className="mt-2 space-y-2">
                {duda.candidates.map((candidato) => (
                  <li key={candidato.id}>
                    <button
                      type="button"
                      onClick={() => onResolverDuda(candidato.id)}
                      className="w-full rounded-xl border border-borde bg-mesa px-4 py-3 text-left"
                    >
                      <span className="block font-semibold text-tinta">
                        {candidato.payerName || 'Pagador sin nombre'}
                      </span>
                      <span className="mt-1 block text-sm text-desvaida">
                        {lineaCandidato(candidato)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <p className="shrink-0 text-sm font-medium text-desvaida">
          {cobro.paymentTime}
        </p>
      </div>
    </article>
  )
}
