import { useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { formatearImporte } from '../../domain/totales/calculo.ts'
import type { ComprobanteHistorico } from '../../domain/ventas-historicas/tipos.ts'

const ALTO = 44

export function ListaDeComprobantes({
  comprobantes,
}: {
  readonly comprobantes: readonly ComprobanteHistorico[]
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizador = useVirtualizer({
    count: comprobantes.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ALTO,
    overscan: 8,
    initialRect: { width: 800, height: 320 },
  })

  return (
    <div
      ref={scrollRef}
      className="mt-3 h-80 overflow-auto rounded-2xl border border-borde"
      data-testid="lista-comprobantes-historicos"
    >
      <div
        className="relative w-full"
        style={{ height: virtualizador.getTotalSize() }}
      >
        {virtualizador.getVirtualItems().map((virtual) => {
          const comprobante = comprobantes[virtual.index]
          if (comprobante === undefined) return null
          const numero =
            comprobante.serie.length === 0
              ? comprobante.numero
              : `${comprobante.serie}-${comprobante.numero}`
          return (
            <div
              key={`${comprobante.fecha}-${numero}-${virtual.index}`}
              className="absolute top-0 left-0 grid w-full grid-cols-[6.5rem_5.5rem_minmax(8rem,1fr)_7rem] items-center gap-2 border-b border-borde px-3 text-cuerpo"
              style={{
                height: virtual.size,
                transform: `translateY(${virtual.start}px)`,
              }}
            >
              <span className="font-mono text-desvaida">
                {comprobante.fecha}
              </span>
              <span className="font-mono">{comprobante.tipo}</span>
              <span className="truncate">
                {comprobante.cliente}
                {comprobante.estado === 'anulado' ? ' · anulado' : ''}
              </span>
              <span className="text-right font-mono">
                {formatearImporte(comprobante.montos.nacional.total)}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
