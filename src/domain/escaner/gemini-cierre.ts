export interface ResultadoAudioDeCierre {
  readonly ventas: number
  readonly caja: number
  readonly gastos: readonly { readonly descripcion: string; readonly monto: number }[]
  readonly efectivoDia: number
}

export const MIN_AUDIO_BYTES_CIERRE = 800
export const MIN_AUDIO_SEGUNDOS_CIERRE = 1

export const PROMPT_AUDIO_CIERRE = `
Escucha este audio de cierre de caja de una ferretería y devuelve SOLO JSON puro.

Tu única fuente de verdad es lo que se ESCUCHE claramente en el audio. No uses conocimiento externo ni completes huecos.

Ejemplo ilustrativo (NO copies estos números ni textos si no los escuchas):
"Ventas 500, caja 120, gastos: transporte 30, almuerzo 45, efectivo del día 200"

Reglas obligatorias:
- Si el audio está vacío, es solo silencio, ruido ambiente, ininteligible, o NO menciona datos de cierre de caja, responde EXACTAMENTE:
  {"ventas":0,"caja":0,"gastos":[],"efectivoDia":0}
- PROHIBIDO inventar, estimar, inferir o rellenar ventas, caja, efectivoDia o gastos.
- PROHIBIDO copiar valores del ejemplo de este prompt.
- Solo incluye un gasto si escuchas explícitamente su descripción y monto.
- "ventas": total de ventas del sistema de facturación (solo si se menciona).
- "caja": efectivo en caja (solo si se menciona).
- "gastos": lista de {"descripcion","monto"}. Si no se mencionan gastos, [].
- "efectivoDia": efectivo del día (no confundir con "caja"; solo si se menciona).
- Usa 0 en campos numéricos NO mencionados en el audio.
- Montos en soles; acepta "soles", "S/" o números hablados.

Formato estricto:
{
  "ventas": number,
  "caja": number,
  "gastos": [{"descripcion": string, "monto": number}],
  "efectivoDia": number
}
`.trim()

export const SCHEMA_AUDIO_CIERRE = {
  type: 'OBJECT',
  properties: {
    ventas: { type: 'NUMBER' },
    caja: { type: 'NUMBER' },
    gastos: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          descripcion: { type: 'STRING' },
          monto: { type: 'NUMBER' },
        },
        required: ['descripcion', 'monto'],
      },
    },
    efectivoDia: { type: 'NUMBER' },
  },
  required: ['ventas', 'caja', 'gastos', 'efectivoDia'],
}

export function normalizarAudioDeCierre(value: unknown): ResultadoAudioDeCierre {
  const data = (value && typeof value === 'object' ? value : {}) as Record<
    string,
    unknown
  >
  const rawGastos = Array.isArray(data.gastos) ? data.gastos : []
  return {
    ventas: Number(data.ventas) || 0,
    caja: Number(data.caja) || 0,
    efectivoDia: Number(data.efectivoDia) || 0,
    gastos: rawGastos
      .map((g) => {
        const item = (g && typeof g === 'object' ? g : {}) as Record<
          string,
          unknown
        >
        return {
          descripcion: String(item.descripcion ?? '').trim(),
          monto: Number(item.monto) || 0,
        }
      })
      .filter((g) => g.descripcion.length > 0 && g.monto > 0),
  }
}

export function dictadoDeCierreVacio(result: ResultadoAudioDeCierre): boolean {
  const hasAmounts =
    result.ventas !== 0 || result.caja !== 0 || result.efectivoDia !== 0
  return !hasAmounts && result.gastos.length === 0
}
