import { useState } from 'react'
import { Smartphone } from 'lucide-react'
import { limaTimeHm } from '../../domain/escaner/fecha-lima.ts'
import { restanteYape } from '../../domain/escaner/cierre-caja.ts'
import type { PendienteYape } from './escuchar-pendientes.ts'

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

export function TarjetaEsperaYape({
  pendiente,
  ahoraMs,
  puedeActuar,
  metodo,
  leidoPorIa,
  onCancelar,
  onResolver,
}: {
  readonly pendiente: PendienteYape
  readonly ahoraMs: number
  readonly puedeActuar: boolean
  readonly metodo?: string
  readonly leidoPorIa?: boolean
  readonly onCancelar: () => void
  readonly onResolver: (notificationId: string) => void
}) {
  const duda = pendiente.status === 'doubt'
  const [abierta, setAbierta] = useState(duda)

  return (
    <article className="rounded-2xl bg-papel p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Smartphone className="size-6 shrink-0 text-sello" aria-hidden />
          <span className="text-etiqueta font-semibold uppercase text-desvaida">
            {metodo ?? 'Último cobro'}
          </span>
          {leidoPorIa ? (
            <span className="rounded-full bg-mesa px-2 py-0.5 text-[10px] font-semibold text-tinta">
              IA
            </span>
          ) : null}
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              duda ? 'bg-mesa text-aviso' : 'bg-mesa text-sello'
            }`}
          >
            {duda ? 'Elegir aviso' : 'Pendiente'}
          </span>
        </div>
        {puedeActuar ? (
          <button
            type="button"
            onClick={onCancelar}
            className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-aviso hover:bg-mesa"
          >
            Cancelar
          </button>
        ) : null}
      </div>
      <button
        type="button"
        className="w-full text-left"
        aria-expanded={duda ? abierta : undefined}
        onClick={() => {
          if (duda) setAbierta((v) => !v)
        }}
      >
        <p className="text-2xl font-bold text-tinta">
          S/ {pendiente.amount.toFixed(2)}
        </p>
        <p
          className={`mt-1 text-sm font-medium ${duda ? 'text-aviso' : 'text-sello'}`}
        >
          {duda ? 'Duda: hay más de un aviso' : 'Esperando pago'}
        </p>
        <p className="mt-1 text-xs text-desvaida">
          Quedan {restanteYape(pendiente.expiresAtMs, ahoraMs)}
        </p>
      </button>
      {duda && abierta ? (
        <ul className="mt-3 space-y-2">
          {pendiente.candidates.map((candidato) => (
            <li key={candidato.id}>
              <button
                type="button"
                disabled={!puedeActuar}
                onClick={() => onResolver(candidato.id)}
                className="w-full rounded-xl border border-borde bg-mesa px-4 py-3 text-left disabled:opacity-50"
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
          {pendiente.candidates.length === 0 ? (
            <li className="text-center text-sm text-desvaida">
              Esperando los avisos de ese monto.
            </li>
          ) : null}
        </ul>
      ) : null}
    </article>
  )
}
