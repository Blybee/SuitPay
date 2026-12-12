/** `AAAA-MM` del mostrador → `AAAAMM` que pide el API del SIRE. */
export function periodoSunat(periodo: string): string {
  return periodo.replace('-', '')
}

/** `AAAA-MM-DD` → `DD/MM/AAAA` del archivo plano. */
export function fechaSunat(iso: string): string {
  const [anio, mes, dia] = iso.split('-')
  return `${dia}/${mes}/${anio}`
}
