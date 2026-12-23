import { useEffect, useState } from 'react'
import {
  fechaDdMmAaaa,
  fechaIsoDesdeDdMmAaaa,
} from '../../domain/escaner/etiquetas-cobro.ts'
import { Campo } from './primitivas.tsx'

/**
 * Fecha civil en dd/mm/aaaa. El `input type="date"` sigue el idioma del
 * navegador; este campo lo controla la app. El valor interno sigue YYYY-MM-DD.
 */
export function CampoFecha({
  id,
  value,
  onChange,
  className,
}: {
  readonly id: string
  readonly value: string
  readonly onChange: (iso: string) => void
  readonly className?: string
}) {
  const [texto, setTexto] = useState(() => fechaDdMmAaaa(value))

  useEffect(() => {
    setTexto(fechaDdMmAaaa(value))
  }, [value])

  return (
    <Campo
      id={id}
      inputMode="numeric"
      autoComplete="off"
      placeholder="dd/mm/aaaa"
      spellCheck={false} // pragma: allowlist secret
      variante="en-linea"
      superficie="papel"
      className={['rounded-full !border-borde bg-papel', className]
        .filter((cada) => typeof cada === 'string')
        .join(' ')}
      value={texto}
      onChange={(evento) => {
        const siguiente = evento.target.value
        setTexto(siguiente)
        const iso = fechaIsoDesdeDdMmAaaa(siguiente)
        if (iso !== null) onChange(iso)
      }}
      onBlur={() => {
        const iso = fechaIsoDesdeDdMmAaaa(texto)
        if (iso === null) setTexto(fechaDdMmAaaa(value))
        else setTexto(fechaDdMmAaaa(iso))
      }}
    />
  )
}
