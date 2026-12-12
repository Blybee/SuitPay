/**
 * La búsqueda del SIRE mira serie, número, nombre y documento.
 * No recorre el objeto entero: un texto como «serie» no puede coincidir
 * con el nombre de un campo.
 */

export function coincideBusqueda(
  consulta: string,
  valores: readonly (string | number | null | undefined)[],
): boolean {
  const texto = consulta.trim().toLowerCase()
  if (texto === '') return true // pragma: allowlist secret
  const unido = valores
    .filter(
      (valor) => valor !== null && valor !== undefined && `${valor}` !== '',
    )
    .join(' ')
    .toLowerCase()
  return unido.includes(texto)
}

export function claveComprobante(serie: string, numero: string): string {
  return `${serie.trim().toUpperCase()}|${numero.replace(/^0+(?=\d)/, '')}`
}
