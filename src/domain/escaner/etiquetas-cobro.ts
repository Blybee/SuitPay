/**
 * Etiquetas de cobro compartidas por Pagos recibidos y el Monitor.
 * El valor interno (YYYY-MM-DD, source crudo) no cambia; solo la vista.
 */

const ORIGENES: Record<string, string> = {
  yape_notif: 'Aviso Yape',
  ocr: 'Foto',
  apk: 'APK',
  listener: 'Listener',
  gemini: 'IA',
}

export function etiquetaDeOrigen(origen: string | undefined): string {
  if (origen === undefined || origen.trim() === '') return '—'
  return ORIGENES[origen] ?? origen
}

export function nombreDeSucursal(sucursal: string): string {
  if (sucursal === 'lampa') return 'Lampa'
  if (sucursal === 'paruro') return 'Paruro'
  return sucursal
}

/** Convierte YYYY-MM-DD a dd/mm/aaaa. Cadena vacía si el valor no es una fecha civil. */
export function fechaDdMmAaaa(iso: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (partes === null) return ''
  return `${partes[3]}/${partes[2]}/${partes[1]}`
}

/**
 * Interpreta dd/mm/aaaa y devuelve YYYY-MM-DD.
 * Rechaza días imposibles (31/02) para no desplazar la consulta al mes siguiente.
 */
export function fechaIsoDesdeDdMmAaaa(texto: string): string | null {
  const partes = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto.trim())
  if (partes === null) return null
  const dia = Number(partes[1])
  const mes = Number(partes[2])
  const anio = Number(partes[3])
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null
  const civil = new Date(Date.UTC(anio, mes - 1, dia))
  if (
    civil.getUTCFullYear() !== anio ||
    civil.getUTCMonth() !== mes - 1 ||
    civil.getUTCDate() !== dia
  ) {
    return null
  }
  return `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}
