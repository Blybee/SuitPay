import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import {
  Clock,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  ScanLine,
  MessageCircle,
  Settings,
  Store,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { usarSesion } from '../../features/sesion/almacen.ts'
import type { Rol } from '../../features/sesion/almacen.ts'
import { MarcaSuitPay } from './MarcaSuitPay.tsx'

/**
 * Sidebar Soft-Pill colapsable: marca arriba, nav, usuario + logout al pie
 * (FR-005a). En móvil: IconButton centrado + menú vertical (Popover API,
 * light-dismiss / Esc). Desktop sin cambios.
 */

const CLAVE_COLAPSADA = 'suitpay.sidebar.colapsada'

export interface ItemDeBarraLateral {
  readonly to:
    | '/'
    | '/configuracion'
    | '/comprobantes'
    | '/administracion'
    | '/administracion/catalogo'
    | '/administracion/series'
    | '/administracion/usuarios'
    | '/administracion/parametros'
    | '/fichaje'
    | '/scanner'
    | '/scanner/monitor'
    | '/scanner/whatsapp'
    | '/acceso'
  readonly etiqueta: string
  readonly icono: LucideIcon
  readonly exacto?: boolean
}

const ITEMS_VENDEDOR: readonly ItemDeBarraLateral[] = [
  { to: '/', etiqueta: 'Inicio', icono: Store, exacto: true },
  {
    to: '/comprobantes',
    etiqueta: 'Comprobantes',
    icono: FileText,
    exacto: false, // pragma: allowlist secret
  },
  {
    to: '/configuracion',
    etiqueta: 'Configuración',
    icono: Settings,
    exacto: false, // pragma: allowlist secret
  },
]

const ITEMS_CAJERO: readonly ItemDeBarraLateral[] = [
  { to: '/scanner', etiqueta: 'Escáner', icono: ScanLine, exacto: true },
  {
    to: '/scanner/monitor',
    etiqueta: 'Monitor',
    icono: Monitor,
    exacto: true,
  },
  {
    to: '/scanner/whatsapp',
    etiqueta: 'WhatsApp',
    icono: MessageCircle,
    exacto: true,
  },
]

const ITEMS_JEFE: readonly ItemDeBarraLateral[] = [
  { to: '/fichaje', etiqueta: 'Fichaje', icono: Clock, exacto: false }, // pragma: allowlist secret
  { to: '/scanner', etiqueta: 'Escáner', icono: ScanLine, exacto: true },
  {
    to: '/scanner/monitor',
    etiqueta: 'Monitor',
    icono: Monitor,
    exacto: true,
  },
  {
    to: '/scanner/whatsapp',
    etiqueta: 'WhatsApp',
    icono: MessageCircle,
    exacto: true,
  },
]

const ITEMS_ADMIN: readonly ItemDeBarraLateral[] = [
  {
    to: '/administracion',
    etiqueta: 'Inicio',
    icono: LayoutDashboard,
    exacto: false, // pragma: allowlist secret
  },
  { to: '/', etiqueta: 'Mostrador', icono: Store, exacto: true },
  {
    to: '/comprobantes',
    etiqueta: 'Comprobantes',
    icono: FileText,
    exacto: false, // pragma: allowlist secret
  },
  { to: '/scanner', etiqueta: 'Escáner', icono: ScanLine, exacto: true },
  {
    to: '/scanner/monitor',
    etiqueta: 'Monitor',
    icono: Monitor,
    exacto: true,
  },
  {
    to: '/scanner/whatsapp',
    etiqueta: 'WhatsApp',
    icono: MessageCircle,
    exacto: true,
  },
]

export function itemsParaRol(rol: Rol | null): readonly ItemDeBarraLateral[] {
  if (rol === 'jefe') return ITEMS_JEFE
  if (rol === 'administrador') return ITEMS_ADMIN
  if (rol === 'cajero') return ITEMS_CAJERO
  return ITEMS_VENDEDOR
}

function unir(...clases: readonly (string | false | undefined)[]): string { // pragma: allowlist secret
  return clases.filter((cada) => typeof cada === 'string').join(' ')
}

function leerColapsada(): boolean {
  if (typeof window === 'undefined') return false // pragma: allowlist secret
  try {
    return window.localStorage.getItem(CLAVE_COLAPSADA) === '1'
  } catch {
    return false // pragma: allowlist secret
  }
}

function itemActivo(pathname: string, item: ItemDeBarraLateral): boolean {
  if (item.exacto) return pathname === item.to
  return pathname === item.to || pathname.startsWith(`${item.to}/`)
}

export interface PropsDeBarraLateral {
  readonly items?: readonly ItemDeBarraLateral[]
}

export function BarraLateral({ items }: PropsDeBarraLateral) {
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const nombre = usarSesion((s) => s.nombre)
  const rol = usarSesion((s) => s.rol)
  const cargando = usarSesion((s) => s.cargando)
  const salir = usarSesion((s) => s.salir)
  const [colapsada, setColapsada] = useState(false) // pragma: allowlist secret
  const [menuMovilAbierto, setMenuMovilAbierto] = useState(false) // pragma: allowlist secret
  const [topeMenuMovil, setTopeMenuMovil] = useState(56)
  const idMenuMovil = useId()
  const menuMovilRef = useRef<HTMLDivElement>(null)
  const barraMovilRef = useRef<HTMLDivElement>(null)

  async function cerrarSesion(): Promise<void> {
    cerrarMenuMovil()
    await salir()
    await navigate({ to: '/acceso' })
  }

  const marcaColapsada = colapsada ? 'true' : 'false' // pragma: allowlist secret
  const enAdmin = pathname.startsWith('/administracion')
  const menu =
    items ??
    (rol === 'jefe'
      ? ITEMS_JEFE
      : rol === 'cajero'
        ? ITEMS_CAJERO
        : enAdmin
          ? ITEMS_ADMIN
          : itemsParaRol(rol))

  useEffect(() => {
    setColapsada(leerColapsada())
  }, [])

  useEffect(() => {
    const barra = barraMovilRef.current
    if (barra === null) return
    const medir = () => {
      setTopeMenuMovil(barra.getBoundingClientRect().bottom)
    }
    medir()
    const observador = new ResizeObserver(medir)
    observador.observe(barra)
    window.addEventListener('resize', medir)
    return () => {
      observador.disconnect()
      window.removeEventListener('resize', medir)
    }
  }, [])

  useEffect(() => {
    const nodo = menuMovilRef.current
    if (nodo !== null && typeof nodo.hidePopover === 'function') {
      try {
        if (nodo.matches(':popover-open')) nodo.hidePopover()
      } catch {
        /* sin Popover */
      }
    }
    setMenuMovilAbierto(false) // pragma: allowlist secret
  }, [pathname])

  function cerrarMenuMovil(): void {
    const nodo = menuMovilRef.current
    if (nodo !== null && typeof nodo.hidePopover === 'function') {
      try {
        if (nodo.matches(':popover-open')) nodo.hidePopover()
      } catch {
        /* entorno sin Popover completo */
      }
    }
    setMenuMovilAbierto(false) // pragma: allowlist secret
  }

  function alternar(): void {
    setColapsada((actual) => {
      const siguiente = !actual
      try {
        window.localStorage.setItem(CLAVE_COLAPSADA, siguiente ? '1' : '0')
      } catch {
        /* sin persistencia si el almacenamiento está bloqueado */
      }
      return siguiente
    })
  }

  return (
    <>
      <div
        ref={barraMovilRef}
        className="grid grid-cols-[1fr_auto] items-center border-b border-borde bg-papel px-3 py-1 md:hidden"
      >
        <p className="justify-self-start text-cuerpo font-bold text-tinta">
          SuitPay
        </p>
        <button
          type="button"
          className={unir(
            'inline-flex size-11 items-center justify-center justify-self-end rounded-full',
            'text-tinta transition-colors hover:bg-mesa',
            'focus-visible:outline-none focus-visible:border focus-visible:border-tinta',
          )}
          aria-label={menuMovilAbierto ? 'Cerrar menú' : 'Abrir menú'}
          aria-expanded={menuMovilAbierto}
          aria-controls={idMenuMovil}
          // Invoker declarativo: evita la carrera light-dismiss + togglePopover
          // (el clic en X cerraba y el onClick lo volvía a abrir).
          popoverTarget={idMenuMovil}
          popoverTargetAction="toggle"
        >
          {menuMovilAbierto ? (
            <X className="size-6" aria-hidden />
          ) : (
            <Menu className="size-6" aria-hidden />
          )}
        </button>
      </div>

      <div
        ref={menuMovilRef}
        id={idMenuMovil}
        popover="auto"
        onToggle={(evento) => {
          setMenuMovilAbierto(evento.newState === 'open')
        }}
        className="barra-lateral-menu-movil border-b border-borde bg-papel shadow-md"
        style={{ top: topeMenuMovil }}
      >
        <nav className="flex flex-col gap-1 px-3 py-2" aria-label="Menú">
          {menu.map((item) => {
            const activo = itemActivo(pathname, item)
            const Icono = item.icono
            return (
              <Link
                key={`${item.to}-${item.etiqueta}`}
                to={item.to}
                onClick={cerrarMenuMovil}
                className={unir(
                  'flex min-h-11 items-center gap-3 rounded-full px-4 text-cuerpo font-bold',
                  'focus-visible:outline-none focus-visible:border-tinta',
                  activo
                    ? 'bg-tinta text-papel'
                    : 'text-desvaida hover:bg-mesa hover:text-tinta',
                )}
                aria-current={activo ? 'page' : undefined}
              >
                <Icono className="size-5 shrink-0" aria-hidden />
                {item.etiqueta}
              </Link>
            )
          })}
        </nav>
        <div className="flex items-center gap-2 border-t border-borde px-3 py-3">
          <p className="min-w-0 flex-1 truncate text-cuerpo font-bold text-tinta">
            {cargando ? '…' : (nombre ?? 'Sin sesión')}
          </p>
          <button
            type="button"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-desvaida transition-colors hover:bg-mesa hover:text-tinta focus-visible:border focus-visible:border-tinta focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => void cerrarSesion()}
            disabled={cargando || nombre === null}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
          >
            <LogOut className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      <aside
        className={unir(
          'hidden h-full shrink-0 flex-col overflow-hidden border-r border-borde bg-papel transition-[width] duration-200 md:flex',
          colapsada
            ? 'w-[var(--ancho-sidebar-colapsada)]'
            : 'w-[var(--ancho-sidebar)]',
        )}
        aria-label="Navegación principal"
        data-colapsada={marcaColapsada}
      >
        <div
          className={unir(
            'flex shrink-0 pb-4 pt-5',
            colapsada ? 'justify-center px-2' : 'items-center gap-3 px-4',
          )}
        >
          {!colapsada && (
            <>
              <MarcaSuitPay className="size-9 shrink-0 text-tinta" />
              <div className="min-w-0 flex-1">
                <p className="text-cabecera font-bold tracking-tight text-tinta">
                  SuitPay
                </p>
              </div>
            </>
          )}
          <button
            type="button"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-desvaida transition-colors hover:bg-mesa hover:text-tinta focus-visible:border focus-visible:border-tinta focus-visible:outline-none"
            onClick={alternar}
            aria-label={colapsada ? 'Expandir menú' : 'Colapsar menú'}
            aria-expanded={!colapsada}
            title={colapsada ? 'Expandir' : 'Colapsar'}
          >
            {colapsada ? (
              <PanelLeftOpen className="size-5" aria-hidden />
            ) : (
              <PanelLeftClose className="size-5" aria-hidden />
            )}
          </button>
        </div>

        <nav
          className={unir(
            'barra-lateral-nav flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto',
            colapsada ? 'items-center px-1' : 'px-3',
          )}
          aria-label="Menú"
        >
          {menu.map((item) => {
            const activo = itemActivo(pathname, item)
            const Icono = item.icono
            return (
              <Link
                key={`${item.to}-${item.etiqueta}`}
                to={item.to}
                title={item.etiqueta}
                className={unir(
                  'relative z-10 flex min-h-11 items-center rounded-full font-bold transition-colors',
                  'focus-visible:outline-none focus-visible:border-tinta',
                  colapsada
                    ? 'w-11 justify-center px-0'
                    : 'gap-3 px-4 text-cuerpo',
                  activo
                    ? 'text-papel'
                    : 'text-desvaida hover:bg-mesa hover:text-tinta',
                )}
                aria-current={activo ? 'page' : undefined}
                aria-label={colapsada ? item.etiqueta : undefined}
              >
                <Icono className="size-5 shrink-0" aria-hidden />
                {!colapsada && item.etiqueta}
              </Link>
            )
          })}
        </nav>

        <div
          className={unir(
            'mt-auto flex shrink-0 items-center border-t border-borde py-3',
            colapsada ? 'justify-center px-1' : 'gap-1 px-3',
          )}
        >
          {!colapsada && (
            <p className="min-w-0 flex-1 truncate text-cuerpo font-bold text-tinta">
              {cargando ? '…' : (nombre ?? 'Sin sesión')}
            </p>
          )}
          <button
            type="button"
            className={unir(
              'inline-flex size-11 shrink-0 items-center justify-center rounded-full',
              'text-desvaida transition-colors',
              'hover:bg-mesa hover:text-tinta',
              'focus-visible:outline-none focus-visible:border focus-visible:border-tinta',
              'disabled:cursor-not-allowed disabled:opacity-40',
            )}
            onClick={() => void cerrarSesion()}
            disabled={cargando || nombre === null}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
          >
            <LogOut className="size-4" aria-hidden />
          </button>
        </div>
      </aside>
    </>
  )
}
