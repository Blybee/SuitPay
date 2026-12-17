import { Outlet, createFileRoute, useRouterState } from '@tanstack/react-router'
import { fuentesDeFichaje } from '../features/fichaje/fuentes.ts'
import { PaginaSolicitarEntrada } from '../features/fichaje/solicitar.tsx'

/**
 * `/fichar` sigue siendo Lampa. `fichar.$sucursal.tsx` cuelga de esta ruta:
 * sin `<Outlet />` el hijo no se pinta y Paruro se vería como Lampa.
 */
export const Route = createFileRoute('/fichar')({
  head: () => ({
    meta: [
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
    ],
    links: fuentesDeFichaje,
  }),
  component: MarcoDeFichar,
})

function MarcoDeFichar() {
  const pathname = useRouterState({
    select: (estado) => estado.location.pathname,
  })
  if (pathname === '/fichar') {
    return <PaginaSolicitarEntrada sucursal="lampa" />
  }
  return <Outlet />
}
