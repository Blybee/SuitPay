import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { z } from 'zod'
import type { AvisoDeCruce } from '../../domain/sire/cruce.ts'
import type { FilaRce } from '../../domain/sire/rce.ts'
import type { FilaRvie } from '../../domain/sire/rvie.ts'
import { exigirIdentidad } from '../../server/auth/verificar.ts'
import {
  ErrorDeSuitPay,
  esErrorDeSuitPay,
  fallar,
} from '../../server/errores.ts'
import { textoDeArchivoSubido } from '../../server/sire/zip.ts'
import {
  avisosDelPeriodo,
  exportarRvie,
  filasRce,
  filasRvie,
  guardarCredenciales,
  guardarProveedor,
  importarRceDesdeApi,
  importarRceDesdeTexto,
  importarRvieDesdeApi,
  importarRvieDesdeTexto,
  consultarTicket,
  probarConexion,
  verCredenciales,
} from '../../server/sire/operaciones.ts'
import type {
  ExportacionRvie,
  ResultadoDeImportacion,
  VistaDeCredenciales,
} from '../../server/sire/operaciones.ts'
import type { PropuestaGuardada } from '../../server/sire/persistencia.ts'

const periodo = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)

const credenciales = z.object({
  usuarioSol: z.string().trim().min(1).max(40),
  claveSol: z.string().min(1).max(80),
  clientId: z.string().trim().min(8).max(80),
  clientSecret: z.string().min(8).max(120),
})

const archivo = z
  .object({
    periodo,
    texto: z.string().max(1_500_000).optional(),
    zipBase64: z.string().max(2_100_000).optional(),
  })
  .refine(
    (dato) =>
      (dato.texto !== undefined && dato.texto.length > 0) ||
      (dato.zipBase64 !== undefined && dato.zipBase64.length > 0),
    { message: 'falta el archivo' },
  )

function textoDelEnvio(data: { texto?: string; zipBase64?: string }): string {
  try {
    return textoDeArchivoSubido(data)
  } catch (error) {
    if (esErrorDeSuitPay(error)) throw error
    fallar('propuesta_no_interpretable')
  }
}

interface Respuesta<T> {
  readonly ok: boolean
  readonly valor?: T
  readonly error?: ReturnType<ErrorDeSuitPay['aRespuesta']>
}

function responder<T>(error: unknown): Respuesta<T> {
  if (esErrorDeSuitPay(error)) {
    return { ok: false, error: error.aRespuesta() } // pragma: allowlist secret
  }
  console.error('[SuitPay] fallo en SIRE')
  return {
    ok: false, // pragma: allowlist secret
    error: new ErrorDeSuitPay('fallo_inesperado').aRespuesta(),
  }
}

async function admin(): Promise<string> {
  const identidad = await exigirIdentidad(getRequestHeaders(), [
    'administrador',
  ])
  return identidad.uid
}

export const verCredencialesSireFn = createServerFn({ method: 'POST' }).handler(
  async (): Promise<Respuesta<VistaDeCredenciales>> => {
    try {
      await admin()
      return { ok: true, valor: await verCredenciales() }
    } catch (error) {
      return responder(error)
    }
  },
)

export const probarConexionSireFn = createServerFn({ method: 'POST' }).handler(
  async (): Promise<Respuesta<{ conectado: true }>> => {
    try {
      await admin()
      return { ok: true, valor: await probarConexion() }
    } catch (error) {
      return responder(error)
    }
  },
)

export const guardarCredencialesSireFn = createServerFn({ method: 'POST' })
  .validator(credenciales)
  .handler(async ({ data }): Promise<Respuesta<VistaDeCredenciales>> => {
    try {
      const autorId = await admin()
      const valor = await guardarCredenciales({
        credenciales: data,
        autorId,
      })
      return { ok: true, valor }
    } catch (error) {
      return responder(error)
    }
  })

export const importarRvieFn = createServerFn({ method: 'POST' })
  .validator(archivo)
  .handler(async ({ data }): Promise<Respuesta<ResultadoDeImportacion>> => {
    try {
      const autorId = await admin()
      return {
        ok: true,
        valor: await importarRvieDesdeTexto({
          periodo: data.periodo,
          texto: textoDelEnvio(data),
          autorId,
        }),
      }
    } catch (error) {
      return responder(error)
    }
  })

export const importarRceFn = createServerFn({ method: 'POST' })
  .validator(archivo)
  .handler(async ({ data }): Promise<Respuesta<ResultadoDeImportacion>> => {
    try {
      const autorId = await admin()
      return {
        ok: true,
        valor: await importarRceDesdeTexto({
          periodo: data.periodo,
          texto: textoDelEnvio(data),
          autorId,
        }),
      }
    } catch (error) {
      return responder(error)
    }
  })

export const pedirRvieFn = createServerFn({ method: 'POST' })
  .validator(z.object({ periodo }))
  .handler(async ({ data }): Promise<Respuesta<ResultadoDeImportacion>> => {
    try {
      const autorId = await admin()
      return {
        ok: true,
        valor: await importarRvieDesdeApi({ ...data, autorId }),
      }
    } catch (error) {
      return responder(error)
    }
  })

export const pedirRceFn = createServerFn({ method: 'POST' })
  .validator(z.object({ periodo }))
  .handler(async ({ data }): Promise<Respuesta<ResultadoDeImportacion>> => {
    try {
      const autorId = await admin()
      return {
        ok: true,
        valor: await importarRceDesdeApi({ ...data, autorId }),
      }
    } catch (error) {
      return responder(error)
    }
  })

export const consultarTicketSireFn = createServerFn({ method: 'POST' })
  .validator(z.object({ periodo, libro: z.enum(['rvie', 'rce']) }))
  .handler(async ({ data }): Promise<Respuesta<ResultadoDeImportacion>> => {
    try {
      const autorId = await admin()
      return { ok: true, valor: await consultarTicket({ ...data, autorId }) }
    } catch (error) {
      return responder(error)
    }
  })

export const leerRvieFn = createServerFn({ method: 'POST' })
  .validator(z.object({ periodo }))
  .handler(
    async ({
      data,
    }): Promise<Respuesta<PropuestaGuardada<FilaRvie> | null>> => {
      try {
        await admin()
        return { ok: true, valor: await filasRvie(data.periodo) }
      } catch (error) {
        return responder(error)
      }
    },
  )

export const leerRceFn = createServerFn({ method: 'POST' })
  .validator(z.object({ periodo }))
  .handler(
    async ({ data }): Promise<Respuesta<PropuestaGuardada<FilaRce> | null>> => {
      try {
        await admin()
        return { ok: true, valor: await filasRce(data.periodo) }
      } catch (error) {
        return responder(error)
      }
    },
  )

export const avisosSireFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      periodo,
      libro: z.enum(['rvie', 'rce', 'todos']),
    }),
  )
  .handler(async ({ data }): Promise<Respuesta<readonly AvisoDeCruce[]>> => {
    try {
      await admin()
      return { ok: true, valor: await avisosDelPeriodo(data) }
    } catch (error) {
      return responder(error)
    }
  })

export const exportarRvieFn = createServerFn({ method: 'POST' })
  .validator(z.object({ periodo }))
  .handler(async ({ data }): Promise<Respuesta<ExportacionRvie>> => {
    try {
      await admin()
      return { ok: true, valor: await exportarRvie(data.periodo) }
    } catch (error) {
      return responder(error)
    }
  })

export const guardarProveedorSireFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      numeroDocumento: z.string().regex(/^\d{11}$/),
      razonSocial: z.string().trim().min(1).max(200),
      tipoDocumento: z.enum(['0', '1', '4', '6', '7']),
    }),
  )
  .handler(async ({ data }): Promise<Respuesta<{ guardado: true }>> => {
    try {
      await admin()
      await guardarProveedor(data)
      return { ok: true, valor: { guardado: true } }
    } catch (error) {
      return responder(error)
    }
  })

export type { AvisoDeCruce, VistaDeCredenciales, ResultadoDeImportacion }
