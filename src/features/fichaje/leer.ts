import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore'
import type { Timestamp } from 'firebase/firestore'
import type { Local } from '../../domain/locales/mapa.ts'
import {
  cantidadDeDias,
  horariosDesde,
  isoDeDia,
  sucursalDeFichaje,
  tipoDeSolicitudGuardado,
} from '../../domain/fichaje/reglas.ts'
import type {
  EstadoDeMarca,
  HorarioSemanal,
  TipoDeSolicitud,
} from '../../domain/fichaje/reglas.ts'
import { obtenerBaseDeDatos } from '../../infra/firebase/cliente.ts'

export interface SolicitudPendiente {
  readonly id: string
  readonly nombre: string
  readonly sucursal: Local
  readonly tipo: TipoDeSolicitud
  readonly solicitadaEn: Date | null
}

export interface MarcaAprobada {
  readonly id: string
  readonly nombre: string
  readonly nombreClave: string
  readonly sucursal: Local
  readonly diaLima: string
  /** Null cuando el día solo tiene salida: no cuenta como presente ni falta. */
  readonly estadoDia: EstadoDeMarca | null
  readonly horaEntrada: Date | null
  readonly horaSalida: Date | null
  readonly folio: number | null
  readonly observacion: string | null
  readonly origen: 'solicitud' | 'manual'
}

export interface UltimoRegistro {
  readonly nombre: string
  readonly folio: number
  readonly sucursal: Local
  readonly diaLima: string
  readonly hora: string
  readonly estadoDia: EstadoDeMarca | null
  readonly tipo: TipoDeSolicitud
}

export interface PersonaDeRoster {
  readonly clave: string
  readonly nombre: string
}

const ESTADOS: readonly string[] = [
  'presente',
  'tardanza',
  'falta',
  'justificado',
]

function aFecha(valor: unknown): Date | null {
  if (
    valor !== null &&
    typeof valor === 'object' &&
    'toDate' in valor &&
    typeof (valor as Timestamp).toDate === 'function'
  ) {
    return (valor as Timestamp).toDate()
  }
  return null
}

function esEstado(valor: unknown): valor is EstadoDeMarca {
  return typeof valor === 'string' && ESTADOS.includes(valor)
}

export function usarColaFichaje(): {
  readonly solicitudes: readonly SolicitudPendiente[]
  readonly listo: boolean
} {
  const [solicitudes, setSolicitudes] = useState<readonly SolicitudPendiente[]>(
    [],
  )
  const [listo, setListo] = useState(false)

  useEffect(() => {
    const consulta = query(
      collection(obtenerBaseDeDatos(), 'fichajes'),
      where('estadoSolicitud', '==', 'pendiente'),
    )
    return onSnapshot(
      consulta,
      (instantanea) => {
        const lista = instantanea.docs.map((documento) => ({
          id: documento.id,
          nombre: String(documento.get('nombre') ?? ''),
          sucursal: sucursalDeFichaje(documento.get('sucursal')),
          tipo: tipoDeSolicitudGuardado(documento.get('tipo')),
          solicitadaEn: aFecha(documento.get('solicitadaEn')),
        }))
        lista.sort(
          (una, otra) =>
            (otra.solicitadaEn?.getTime() ?? 0) -
            (una.solicitadaEn?.getTime() ?? 0),
        )
        setSolicitudes(lista)
        setListo(true)
      },
      () => setListo(true),
    )
  }, [])

  return { solicitudes, listo }
}

export function usarMesFichaje(
  anio: number,
  mes: number,
): {
  readonly marcas: readonly MarcaAprobada[]
  readonly listo: boolean
} {
  const [marcas, setMarcas] = useState<readonly MarcaAprobada[]>([])
  const [listo, setListo] = useState(false)
  const inicio = isoDeDia(anio, mes, 1)
  const fin = isoDeDia(anio, mes, cantidadDeDias(anio, mes))

  useEffect(() => {
    const consulta = query(
      collection(obtenerBaseDeDatos(), 'fichajes'),
      where('diaLima', '>=', inicio),
      where('diaLima', '<=', fin),
    )
    return onSnapshot(
      consulta,
      (instantanea) => {
        setMarcas(
          instantanea.docs.flatMap((documento) => {
            if (documento.get('estadoSolicitud') !== 'aprobada') return []
            const estado = documento.get('estadoDia')
            const diaLima = documento.get('diaLima')
            const horaEntrada = aFecha(documento.get('horaEntrada'))
            const horaSalida = aFecha(documento.get('horaSalida'))
            const estadoDia = esEstado(estado) ? estado : null
            if (typeof diaLima !== 'string') return []
            if (
              estadoDia === null &&
              horaEntrada === null &&
              horaSalida === null
            ) {
              return []
            }
            const origen =
              documento.get('origen') === 'manual' ? 'manual' : 'solicitud'
            const folio = documento.get('folio')
            return [
              {
                id: documento.id,
                nombre: String(documento.get('nombre') ?? ''),
                nombreClave: String(documento.get('nombreClave') ?? ''),
                sucursal: sucursalDeFichaje(documento.get('sucursal')),
                diaLima,
                estadoDia,
                horaEntrada,
                horaSalida,
                folio: typeof folio === 'number' ? folio : null,
                observacion:
                  typeof documento.get('observacion') === 'string'
                    ? documento.get('observacion')
                    : null,
                origen,
              },
            ]
          }),
        )
        setListo(true)
      },
      () => setListo(true),
    )
  }, [inicio, fin])

  return { marcas, listo }
}

export function usarRosterFichaje(): {
  readonly personas: readonly PersonaDeRoster[]
  readonly horarios: Readonly<Record<string, HorarioSemanal>>
} {
  const [personas, setPersonas] = useState<readonly PersonaDeRoster[]>([])
  const [horarios, setHorarios] = useState<
    Readonly<Record<string, HorarioSemanal>>
  >({})

  useEffect(() => {
    return onSnapshot(
      doc(obtenerBaseDeDatos(), 'config', 'rosterFichaje'),
      (instantanea) => {
        const lista = instantanea.get('nombres')
        setHorarios(horariosDesde(instantanea.get('horarios')))
        if (!Array.isArray(lista)) {
          setPersonas([])
          return
        }
        setPersonas(
          lista.flatMap((cada) => {
            if (typeof cada !== 'object' || cada === null) return []
            const fila = cada as Record<string, unknown>
            if (
              typeof fila['clave'] !== 'string' ||
              typeof fila['nombre'] !== 'string'
            ) {
              return []
            }
            return [{ clave: fila['clave'], nombre: fila['nombre'] }]
          }),
        )
      },
    )
  }, [])

  return { personas, horarios }
}

export function usarUltimoFichaje(): UltimoRegistro | null {
  const [ultimo, setUltimo] = useState<UltimoRegistro | null>(null)

  useEffect(() => {
    return onSnapshot(
      doc(obtenerBaseDeDatos(), 'config', 'ultimoFichaje'),
      (instantanea) => {
        if (!instantanea.exists()) {
          setUltimo(null)
          return
        }
        const estado = instantanea.get('estadoDia')
        const tipo = tipoDeSolicitudGuardado(instantanea.get('tipo'))
        const estadoDia = esEstado(estado) ? estado : null
        if (estadoDia === null && tipo !== 'salida') {
          setUltimo(null)
          return
        }
        const folio = instantanea.get('folio')
        setUltimo({
          nombre: String(instantanea.get('nombre') ?? ''),
          folio: typeof folio === 'number' ? folio : 0,
          sucursal: sucursalDeFichaje(instantanea.get('sucursal')),
          diaLima: String(instantanea.get('diaLima') ?? ''),
          hora: String(instantanea.get('hora') ?? ''),
          estadoDia,
          tipo,
        })
      },
    )
  }, [])

  return ultimo
}
