import { useEffect, useId, useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent } from 'react'
import { Camera, Loader2, Scissors, Wrench } from 'lucide-react'
import { Boton } from './primitivas.tsx'

/**
 * Pie: un solo icono abre Captura y Dividir hacia arriba.
 *
 * El menú de Catálogo abre hacia abajo y solo en móvil; este se ancla
 * al disparador del pie para no tapar el total ni Emitir.
 */

const AYUDA_DIVIDIR =
  'Parte líneas enteras o una cantidad hacia el otro workspace.'

export function MenuHerramientas({
  onCapturar,
  capturando = false,
  puedeCapturar = false,
  onDividir,
}: {
  readonly onCapturar: () => void
  readonly capturando?: boolean
  readonly puedeCapturar?: boolean
  readonly onDividir: () => void
}) {
  const idMenu = useId()
  const idAyuda = useId()
  const [abierto, setAbierto] = useState(false)
  const cajaRef = useRef<HTMLDivElement>(null)
  const capturaRef = useRef<HTMLButtonElement>(null)
  const dividirRef = useRef<HTMLButtonElement>(null)
  const devolverFoco = useRef(false)

  useEffect(() => {
    if (!abierto) {
      if (devolverFoco.current) {
        devolverFoco.current = false
        cajaRef.current
          ?.querySelector<HTMLButtonElement>(
            '[data-testid="herramientas-pedido"]',
          )
          ?.focus()
      }
      return
    }
    const primero =
      puedeCapturar && !capturando ? capturaRef.current : dividirRef.current
    primero?.focus()
  }, [abierto, puedeCapturar, capturando])

  useEffect(() => {
    if (!abierto) return
    function alPuntero(evento: PointerEvent): void {
      if (cajaRef.current?.contains(evento.target as Node)) return
      setAbierto(false)
    }
    document.addEventListener('pointerdown', alPuntero)
    return () => document.removeEventListener('pointerdown', alPuntero)
  }, [abierto])

  function cerrar(foco: boolean): void {
    devolverFoco.current = foco
    setAbierto(false)
  }

  function elegir(accion: () => void, habilitada: boolean): void {
    if (!habilitada) return
    cerrar(false)
    accion()
  }

  function alTeclaMenu(evento: KeyboardEvent<HTMLDivElement>): void {
    const items = [capturaRef.current, dividirRef.current].filter(
      (nodo): nodo is HTMLButtonElement => nodo !== null,
    )
    const actual = items.indexOf(document.activeElement as HTMLButtonElement)
    if (evento.key === 'Escape') {
      evento.preventDefault()
      cerrar(true)
      return
    }
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault()
      const paso = evento.key === 'ArrowDown' ? 1 : -1
      const siguiente = items[(actual + paso + items.length) % items.length]
      siguiente?.focus()
    }
  }

  function alSalir(evento: FocusEvent<HTMLDivElement>): void {
    const siguiente = evento.relatedTarget
    if (siguiente instanceof Node && cajaRef.current?.contains(siguiente))
      return
    window.setTimeout(() => {
      if (cajaRef.current?.contains(document.activeElement)) return
      setAbierto(false)
    }, 0)
  }

  return (
    <div ref={cajaRef} className="relative" onBlur={alSalir}>
      <Boton
        tamano="icono"
        variante="secundario"
        aria-label="Herramientas"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={idMenu}
        aria-busy={capturando || undefined}
        data-testid="herramientas-pedido"
        onClick={() => setAbierto((actual) => !actual)}
      >
        {capturando ? (
          <Loader2
            className="size-5 animate-spin motion-reduce:animate-none"
            aria-hidden
          />
        ) : (
          <Wrench className="size-5" aria-hidden />
        )}
      </Boton>
      <div
        id={idMenu}
        role="menu"
        tabIndex={-1}
        aria-label="Herramientas del pedido"
        data-open={abierto ? 'true' : undefined}
        className="menu-herramientas absolute bottom-full left-0 z-30 mb-2 w-[20.5rem] flex-col gap-1 rounded-2xl border border-borde bg-papel p-2 shadow-md"
        onKeyDown={alTeclaMenu}
      >
        <p id={idAyuda} className="sr-only">
          {AYUDA_DIVIDIR}
        </p>
        <button
          ref={capturaRef}
          type="button"
          role="menuitem"
          tabIndex={-1}
          disabled={!puedeCapturar || capturando}
          aria-keyshortcuts="Shift+Alt+C"
          className="flex min-h-11 w-full items-center gap-3 rounded-full px-4 text-left text-cuerpo font-bold text-tinta transition-[color,background-color] duration-rapida ease-salida hover:bg-mesa focus-visible:outline-none focus-visible:border focus-visible:border-tinta disabled:cursor-not-allowed disabled:text-desvaida motion-reduce:transition-none"
          onClick={() => elegir(onCapturar, puedeCapturar && !capturando)}
        >
          <Camera className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">Captura</span>
          <kbd className="font-mono text-etiqueta font-normal text-desvaida">
            Mayús+Alt+C
          </kbd>
        </button>
        <button
          ref={dividirRef}
          type="button"
          role="menuitem"
          tabIndex={-1}
          aria-describedby={idAyuda}
          aria-keyshortcuts="Shift+Alt+D"
          title={AYUDA_DIVIDIR}
          className="flex min-h-11 w-full items-center gap-3 rounded-full px-4 text-left text-cuerpo font-bold text-tinta transition-[color,background-color] duration-rapida ease-salida hover:bg-mesa focus-visible:outline-none focus-visible:border focus-visible:border-tinta motion-reduce:transition-none"
          onClick={() => elegir(onDividir, true)}
        >
          <Scissors className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">Dividir pedido</span>
          <kbd className="font-mono text-etiqueta font-normal text-desvaida">
            Mayús+Alt+D
          </kbd>
        </button>
      </div>
    </div>
  )
}
