/**
 * Atajos del pie de herramientas.
 *
 * Mayús+Alt+D divide y Mayús+Alt+C captura. Alt solo, o Ctrl+Mayús,
 * no cuentan: chocan con el navegador y con escribir en un campo.
 */

export type AtajoDeHerramientas = 'dividir' | 'captura'

export function atajoDeHerramientas(evento: {
  readonly altKey: boolean
  readonly shiftKey: boolean
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly code: string
  readonly target: EventTarget | null
}): AtajoDeHerramientas | null {
  if (!evento.altKey || !evento.shiftKey || evento.ctrlKey || evento.metaKey) {
    return null
  }
  if (focoEnCampoDeTexto(evento.target)) return null
  if (evento.code === 'KeyD') return 'dividir'
  if (evento.code === 'KeyC') return 'captura'
  return null
}

function focoEnCampoDeTexto(destino: EventTarget | null): boolean {
  if (!(destino instanceof HTMLElement)) return false
  const etiqueta = destino.tagName
  if (etiqueta === 'INPUT' || etiqueta === 'TEXTAREA') return true
  return destino.isContentEditable
}
