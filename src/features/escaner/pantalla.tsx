import { Link } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Camera, ScanLine } from 'lucide-react'
import { usarSesion } from '../sesion/almacen.ts'
import { usarNotificaciones } from '../notificaciones/almacen.ts'
import { Boton, Campo, Etiqueta } from '../../ui/componentes/primitivas.tsx'
import { fechaLimaHoy, escucharCobros } from './escuchar-cobros.ts'
import type { CobroDelDia } from './escuchar-cobros.ts'
import { escucharPendientesYape } from './escuchar-pendientes.ts'
import type { PendienteYape } from './escuchar-pendientes.ts'
import { CapturaDeComprobante } from './camara.tsx'
import { rutaDeImagen, subirImagenDeCobro } from './almacenamiento.ts'
import type { MotorDeEscaneo } from './almacenamiento.ts'
import { leerConSaloOcr } from './salo-ocr.ts'
import {
  borrarCobroFn,
  cancelarYapePendienteFn,
  crearYapePendienteFn,
  leerSucursalDeCajaFn,
  procesarImagenVisionFn,
  registrarPagoGeminiFn,
  registrarPagoSaloOcrFn,
  resolverYapeDudaFn,
  verificarCobroManualFn,
} from './escaner.funciones.ts'

type Modo = 'ocr' | 'ia'
type MotorOcr = 'salo' | 'vision'

interface Pendiente {
  readonly id: string
  readonly previewUrl: string
  readonly estado: string
  readonly error?: string
}

export function PantallaEscaner() {
  const uid = usarSesion((s) => s.uid)
  const rol = usarSesion((s) => s.rol)
  const [sucursal, setSucursal] = useState<'lampa' | 'paruro' | null>(null)
  const [modo, setModo] = useState<Modo>('ocr')
  const [motor, setMotor] = useState<MotorOcr>('salo')
  const [camara, setCamara] = useState(false) // pragma: allowlist secret
  const [pendientes, setPendientes] = useState<Pendiente[]>([])
  const [cobros, setCobros] = useState<CobroDelDia[]>([])
  const [esperas, setEsperas] = useState<PendienteYape[]>([])
  const [montoYape, setMontoYape] = useState('')
  const hoy = fechaLimaHoy()

  const avisar = usarNotificaciones((s) => s.mostrar)

  useEffect(() => {
    void leerSucursalDeCajaFn().then((respuesta) => {
      const valor =
        respuesta.ok &&
        respuesta.resultado &&
        typeof respuesta.resultado === 'object' &&
        'sucursal' in respuesta.resultado
          ? (respuesta.resultado as { sucursal: unknown }).sucursal
          : null
      if (valor === 'lampa' || valor === 'paruro') setSucursal(valor)
    })
  }, [])

  useEffect(() => {
    if (!sucursal) return
    const dejarCobros = escucharCobros({
      fechas: [hoy],
      sucursal,
      onDatos: setCobros,
      onError: () => avisar({ tono: 'error', mensaje: 'No se pudieron leer los cobros.' }),
    })
    const dejarEsperas = escucharPendientesYape({
      sucursal,
      onDatos: setEsperas,
      onError: () =>
        avisar({ tono: 'error', mensaje: 'No se pudieron leer las esperas Yape.' }),
    })
    return () => {
      dejarCobros()
      dejarEsperas()
    }
  }, [sucursal, hoy, avisar])

  const total = useMemo(
    () => cobros.reduce((suma, cobro) => suma + cobro.amount, 0),
    [cobros],
  )

  const procesar = useCallback(
    async (blob: Blob, previewUrl: string) => {
      if (!uid) return
      const id = crypto.randomUUID()
      setPendientes((prev) => [{ id, previewUrl, estado: 'Subiendo…' }, ...prev])
      const motorUsado: MotorDeEscaneo = modo === 'ia' ? 'gemini' : motor
      const filePath = rutaDeImagen(motorUsado, uid, Date.now())
      try {
        await subirImagenDeCobro(filePath, blob)
        setPendientes((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, estado: 'Leyendo…' } : item,
          ),
        )
        let respuesta
        if (modo === 'ia') {
          respuesta = await registrarPagoGeminiFn({ data: { filePath } })
        } else if (motor === 'salo') {
          const texto = await leerConSaloOcr(blob)
          respuesta = await registrarPagoSaloOcrFn({
            data: { filePath, rawText: texto },
          })
        } else {
          respuesta = await procesarImagenVisionFn({ data: { filePath } })
        }
        if (!respuesta.ok) {
          throw new Error(respuesta.error?.mensaje ?? 'No se pudo registrar el cobro.')
        }
        if (respuesta.resultado === 'unrecognized') {
          throw new Error('No se reconoció el monto. Reintenta o cambia a IA.')
        }
        setPendientes((prev) => prev.filter((item) => item.id !== id))
        avisar({ tono: 'exito', mensaje: 'Cobro registrado.' })
      } catch (error) {
        const mensaje =
          error instanceof Error ? error.message : 'No se pudo procesar el comprobante.'
        setPendientes((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, estado: 'Error', error: mensaje } : item,
          ),
        )
        avisar({ tono: 'error', mensaje })
      }
    },
    [uid, modo, motor, avisar],
  )

  async function esperarYape(): Promise<void> {
    const amount = Number(montoYape.replace(',', '.'))
    if (!Number.isFinite(amount) || amount <= 0) {
      avisar({ tono: 'error', mensaje: 'Indica el monto de la espera Yape.' })
      return
    }
    const respuesta = await crearYapePendienteFn({ data: { amount } })
    if (!respuesta.ok) {
      avisar({
        tono: 'error',
        mensaje: respuesta.error?.mensaje ?? 'No se pudo abrir la espera Yape.',
      })
      return
    }
    setMontoYape('')
    avisar({ tono: 'info', mensaje: 'Esperando el aviso de Yape.' })
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-cabecera font-bold">Escáner de cobros</h1>
          <p className="text-sm text-desvaida">
            {sucursal ? `Sucursal ${sucursal}` : 'Falta sucursal en el usuario'} · {hoy}
          </p>
        </div>
        <Link
          to="/scanner/monitor"
          className="text-sm font-bold text-sello underline-offset-2 hover:underline"
        >
          Monitor
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        <Boton
          variante={modo === 'ocr' ? 'principal' : 'secundario'}
          tamano="compacto"
          onClick={() => setModo('ocr')}
        >
          OCR
        </Boton>
        <Boton
          variante={modo === 'ia' ? 'principal' : 'secundario'}
          tamano="compacto"
          onClick={() => setModo('ia')}
        >
          IA
        </Boton>
        {modo === 'ocr' ? (
          <>
            <Boton
              variante={motor === 'salo' ? 'principal' : 'secundario'}
              tamano="compacto"
              onClick={() => setMotor('salo')}
            >
              Salo OCR
            </Boton>
            <Boton
              variante={motor === 'vision' ? 'principal' : 'secundario'}
              tamano="compacto"
              onClick={() => setMotor('vision')}
            >
              Vision
            </Boton>
          </>
        ) : null}
        <Boton variante="principal" onClick={() => setCamara(true)}>
          <Camera className="size-4" />
          Escanear
        </Boton>
      </div>

      <form
        className="flex flex-wrap items-end gap-2 rounded-2xl border border-borde bg-papel p-3"
        onSubmit={(evento) => {
          evento.preventDefault()
          void esperarYape()
        }}
      >
        <div className="min-w-32 flex-1">
          <Etiqueta htmlFor="monto-yape">Espera Yape (S/)</Etiqueta>
          <Campo
            id="monto-yape"
            inputMode="decimal"
            value={montoYape}
            onChange={(e) => setMontoYape(e.target.value)}
          />
        </div>
        <Boton type="submit" variante="secundario">
          <ScanLine className="size-4" />
          Esperar
        </Boton>
      </form>

      {esperas.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {esperas.map((espera) => (
            <li
              key={espera.id}
              className="rounded-2xl border border-borde bg-papel p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold">
                  Yape S/ {espera.amount.toFixed(2)} ·{' '}
                  {espera.status === 'doubt' ? 'elige el aviso' : 'esperando'}
                </p>
                {rol !== 'jefe' ? (
                  <Boton
                    tamano="compacto"
                    variante="discreto"
                    onClick={() =>
                      void cancelarYapePendienteFn({
                        data: { pendingId: espera.id },
                      })
                    }
                  >
                    Cancelar
                  </Boton>
                ) : null}
              </div>
              {espera.status === 'doubt'
                ? espera.candidates.map((candidato) => (
                    <div
                      key={candidato.id}
                      className="mt-2 flex items-center justify-between gap-2"
                    >
                      <p className="text-sm text-desvaida">
                        {candidato.payerName || 'Sin nombre'} ·{' '}
                        {candidato.securityCode || 'sin código'}
                      </p>
                      {rol !== 'jefe' ? (
                        <Boton
                          tamano="compacto"
                          onClick={() =>
                            void resolverYapeDudaFn({
                              data: {
                                pendingId: espera.id,
                                notificationId: candidato.id,
                              },
                            })
                          }
                        >
                          Vincular
                        </Boton>
                      ) : null}
                    </div>
                  ))
                : null}
            </li>
          ))}
        </ul>
      ) : null}

      {pendientes.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {pendientes.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-3 rounded-2xl border border-borde bg-papel p-2"
            >
              <img src={item.previewUrl} alt="" className="size-12 rounded-lg object-cover" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{item.estado}</p>
                {item.error ? (
                  <p className="text-sm text-aviso">{item.error}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <section className="rounded-2xl border border-borde bg-papel p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-cuerpo font-bold">Cobros de hoy</h2>
          <p className="font-mono text-sm">S/ {total.toFixed(2)}</p>
        </div>
        {cobros.length === 0 ? (
          <p className="text-sm text-desvaida">Aún no hay cobros.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {cobros.slice(0, 12).map((cobro) => (
              <li
                key={cobro.id}
                className="flex items-center justify-between gap-2 border-b border-borde py-2 last:border-0"
              >
                <div>
                  <p className="font-bold">S/ {cobro.amount.toFixed(2)}</p>
                  <p className="text-sm text-desvaida">
                    {cobro.paymentMethod} · {cobro.paymentTime || '—'} ·{' '}
                    {cobro.transactionCode || 'sin código'}
                  </p>
                </div>
                <div className="flex gap-1">
                  {rol !== 'jefe' && !cobro.manualVerified ? (
                    <Boton
                      tamano="compacto"
                      onClick={() =>
                        void verificarCobroManualFn({
                          data: { paymentId: cobro.id },
                        })
                      }
                    >
                      Verificar
                    </Boton>
                  ) : null}
                  {rol !== 'jefe' ? (
                    <Boton
                      tamano="compacto"
                      variante="peligro"
                      onClick={() =>
                        void borrarCobroFn({ data: { paymentId: cobro.id } })
                      }
                    >
                      Quitar
                    </Boton>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {camara ? (
        <CapturaDeComprobante
          onCerrar={() => {
            setCamara(false) // pragma: allowlist secret
          }}
          onConfirmar={({ blob, previewUrl }) => {
            setCamara(false) // pragma: allowlist secret
            void procesar(blob, previewUrl)
          }}
        />
      ) : null}
    </div>
  )
}
