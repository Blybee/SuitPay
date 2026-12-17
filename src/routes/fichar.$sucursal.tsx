import { createFileRoute, notFound } from '@tanstack/react-router'
import { esLocal, ETIQUETA_DE_LOCAL } from '../domain/locales/mapa.ts'
import { fuentesDeFichaje } from '../features/fichaje/fuentes.ts'
import { PaginaSolicitarEntrada } from '../features/fichaje/solicitar.tsx'

export const Route = createFileRoute('/fichar/$sucursal')({
  beforeLoad: ({ params }) => {
    if (!esLocal(params.sucursal)) throw notFound()
  },
  head: ({ params }) => ({
    meta: [
      {
        title: esLocal(params.sucursal)
          ? `Solicitar entrada — ${ETIQUETA_DE_LOCAL[params.sucursal]}`
          : 'Solicitar entrada — Fichaje',
      },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
    ],
    links: fuentesDeFichaje,
  }),
  component: SolicitarEnSucursal,
})

function SolicitarEnSucursal() {
  const { sucursal } = Route.useParams()
  if (!esLocal(sucursal)) throw notFound()
  return <PaginaSolicitarEntrada sucursal={sucursal} />
}
