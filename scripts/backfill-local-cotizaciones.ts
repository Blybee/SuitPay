/**
 * Rellena `local` y `establecimientoId` en cotizaciones pendientes que no
 * los tienen, a partir de la serie del creador. No toca las que ya tienen
 * local ni las que no están pendientes.
 *
 * Por omisión no escribe (dry-run). `--aplicar` persiste.
 *
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
 *   GOOGLE_CLOUD_PROJECT=demo-suitpay \
 *   node --experimental-strip-types scripts/backfill-local-cotizaciones.ts
 *
 *   node --experimental-strip-types scripts/backfill-local-cotizaciones.ts --aplicar
 */
import { backfillLocalDeCotizaciones } from '../src/server/cotizaciones/backfill-local.ts'

const aplicar = process.argv.includes('--aplicar')
const informe = await backfillLocalDeCotizaciones({ aplicar })

console.log(
  JSON.stringify(
    {
      aplicar: informe.aplicar,
      examinadas: informe.examinadas,
      escrituras: informe.escrituras.length,
      omitidas: informe.omitidas,
      ids: informe.escrituras.map((cada) => cada.id),
    },
    null,
    2,
  ),
)
