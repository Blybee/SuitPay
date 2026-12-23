import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { CabeceraAdmin } from '../../features/administracion/cabecera-admin.tsx'
import { usarNotificaciones } from '../../features/notificaciones/almacen.ts'
import { GuardaSesion } from '../../features/sesion/GuardaSesion.tsx'
import {
  actualizarUsuarioFn,
  crearUsuarioFn,
  listarUsuariosFn,
} from '../../features/usuarios/usuarios.funciones.ts'
import type { UsuarioListado } from '../../features/usuarios/usuarios.funciones.ts'
import { registrarDispositivoYapeFn } from '../../features/escaner/escaner.funciones.ts'
import { Boton, Campo, Etiqueta } from '../../ui/componentes/primitivas.tsx'
import { Selector } from '../../ui/componentes/Selector.tsx'

/**
 * Gestión de usuarios y roles (T084 / FR-005).
 */

type RolDeUsuario = 'vendedor' | 'administrador' | 'jefe' | 'cajero'
type SucursalDeUsuario = 'lampa' | 'paruro'

const OPCIONES_DE_ROL: readonly { valor: RolDeUsuario; etiqueta: string }[] = [
  { valor: 'vendedor', etiqueta: 'Vendedor' },
  { valor: 'administrador', etiqueta: 'Administrador' },
  { valor: 'jefe', etiqueta: 'Jefe' },
  { valor: 'cajero', etiqueta: 'Cajero' },
]

export const Route = createFileRoute('/administracion/usuarios')({
  component: () => (
    <GuardaSesion roles={['administrador']}>
      <PantallaDeUsuarios />
    </GuardaSesion>
  ),
})

function PantallaDeUsuarios() {
  const [usuarios, setUsuarios] = useState<readonly UsuarioListado[]>([])
  const [ocupado, setOcupado] = useState(false) // pragma: allowlist secret

  function avisar(tono: 'exito' | 'error' | 'info', mensaje: string): void {
    usarNotificaciones.getState().mostrar({ tono, mensaje })
  }
  const [correo, setCorreo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [nombre, setNombre] = useState('')
  const [rol, setRol] = useState<RolDeUsuario>('vendedor')
  const [sucursal, setSucursal] = useState<SucursalDeUsuario>('lampa')
  const [deviceId, setDeviceId] = useState('caja-yape-1')
  const [tokenDispositivo, setTokenDispositivo] = useState<string | null>(null)

  async function cargar(): Promise<void> {
    setOcupado(true)
    try {
      const respuesta = await listarUsuariosFn()
      if (respuesta.ok !== true || respuesta.usuarios === undefined) {
        avisar(
          'error',
          respuesta.error?.mensaje ??
            'No se pudieron listar usuarios. Comprueba la sesión y el projectId del servidor.',
        )
        return
      }
      setUsuarios(respuesta.usuarios)
    } catch (err) {
      avisar(
        'error',
        err instanceof Error
          ? err.message
          : 'No se pudieron listar usuarios (fallo de red o del servidor).',
      )
    } finally {
      setOcupado(false) // pragma: allowlist secret
    }
  }

  useEffect(() => {
    void cargar()
  }, [])

  async function crear(evento: FormEvent): Promise<void> {
    evento.preventDefault()
    setOcupado(true)
    try {
      const respuesta = await crearUsuarioFn({
        data: {
          correo,
          contrasena,
          nombre,
          rol,
          sucursal,
        },
      })
      if (respuesta.ok !== true) {
        avisar(
          'error',
          respuesta.error?.mensaje ??
            'No se pudo crear el usuario. Si el fallo persiste, revisa GOOGLE_CLOUD_PROJECT en App Hosting.',
        )
        return
      }
      setCorreo('')
      setContrasena('')
      setNombre('')
      setRol('vendedor')
      setSucursal('lampa')
      avisar('exito', 'Usuario creado.')
      await cargar()
    } catch (err) {
      avisar(
        'error',
        err instanceof Error
          ? err.message
          : 'No se pudo crear el usuario (fallo de red o del servidor).',
      )
    } finally {
      setOcupado(false) // pragma: allowlist secret
    }
  }

  async function alternarActivo(usuario: UsuarioListado): Promise<void> {
    setOcupado(true)
    try {
      const respuesta = await actualizarUsuarioFn({
        data: { uid: usuario.uid, activo: !usuario.activo },
      })
      if (respuesta.ok !== true) {
        avisar('error', respuesta.error?.mensaje ?? 'No se pudo actualizar.')
        return
      }
      await cargar()
    } catch (err) {
      avisar('error', err instanceof Error ? err.message : 'Error de red.')
    } finally {
      setOcupado(false) // pragma: allowlist secret
    }
  }

  async function cambiarRol(
    usuario: UsuarioListado,
    nuevoRol: RolDeUsuario,
  ): Promise<void> {
    setOcupado(true)
    try {
      if (nuevoRol === 'cajero' && usuario.sucursal === null) {
        avisar(
          'error',
          'Asigna Lampa o Paruro antes de pasar este usuario a cajero.',
        )
        return
      }
      const respuesta = await actualizarUsuarioFn({
        data: { uid: usuario.uid, rol: nuevoRol },
      })
      if (respuesta.ok !== true) {
        avisar(
          'error',
          respuesta.error?.mensaje ?? 'No se pudo cambiar el rol.',
        )
        return
      }
      await cargar()
    } catch (err) {
      avisar('error', err instanceof Error ? err.message : 'Error de red.')
    } finally {
      setOcupado(false) // pragma: allowlist secret
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-6 py-8">
      <CabeceraAdmin
        titulo="Usuarios"
        descripcion="Alta, rol y activación. El rol se replica en las reivindicaciones del token."
      />

      <form
        onSubmit={crear}
        className="flex flex-col gap-3 rounded-3xl border border-borde bg-papel p-6"
      >
        <h2 className="text-cuerpo font-bold">Nuevo usuario</h2>
        <div>
          <Etiqueta htmlFor="nombre">Nombre</Etiqueta>
          <Campo
            id="nombre"
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            disabled={ocupado}
          />
        </div>
        <div>
          <Etiqueta htmlFor="correo">Correo</Etiqueta>
          <Campo
            id="correo"
            type="email"
            required
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
            disabled={ocupado}
          />
        </div>
        <div>
          <Etiqueta htmlFor="contrasena">Contraseña (mín. 8)</Etiqueta>
          <Campo
            id="contrasena"
            type="password"
            required
            minLength={8}
            value={contrasena}
            onChange={(e) => setContrasena(e.target.value)}
            disabled={ocupado}
          />
        </div>
        <Selector
          id="rol"
          etiqueta="Rol"
          disposicion="columna"
          valor={rol}
          onCambiar={setRol}
          disabled={ocupado}
          opciones={OPCIONES_DE_ROL}
        />
        <Selector
          id="sucursal"
          etiqueta="Sucursal de caja"
          disposicion="columna"
          valor={sucursal}
          onCambiar={setSucursal}
          disabled={ocupado}
          opciones={[
            { valor: 'lampa', etiqueta: 'Lampa' },
            { valor: 'paruro', etiqueta: 'Paruro' },
          ]}
        />
        <Boton type="submit" variante="principal" disabled={ocupado}>
          Crear usuario
        </Boton>
      </form>

      <ul className="flex flex-col gap-3">
        {usuarios.map((usuario) => (
          <li
            key={usuario.uid}
            className="rounded-3xl border border-borde bg-papel p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-cuerpo font-bold text-tinta">
                  {usuario.nombre || '(sin nombre)'}
                </p>
                <p className="font-mono text-etiqueta text-desvaida">
                  {usuario.correo}
                </p>
                <p className="mt-1 font-mono text-etiqueta uppercase text-desvaida">
                  {usuario.activo ? 'activo' : 'desactivado'} · {usuario.rol}
                  {usuario.sucursal ? ` · ${usuario.sucursal}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Selector
                  etiqueta={`Rol de ${usuario.nombre}`}
                  ocultarEtiqueta
                  variante="compacto"
                  valor={usuario.rol}
                  disabled={ocupado}
                  onCambiar={(nuevoRol) => void cambiarRol(usuario, nuevoRol)}
                  opciones={OPCIONES_DE_ROL}
                />
                <Selector
                  etiqueta={`Sucursal de ${usuario.nombre}`}
                  ocultarEtiqueta
                  variante="compacto"
                  valor={usuario.sucursal ?? 'lampa'}
                  disabled={ocupado}
                  onCambiar={(nueva) =>
                    void actualizarUsuarioFn({
                      data: { uid: usuario.uid, sucursal: nueva },
                    }).then(() => cargar())
                  }
                  opciones={[
                    { valor: 'lampa', etiqueta: 'Lampa' },
                    { valor: 'paruro', etiqueta: 'Paruro' },
                  ]}
                />
                <Boton
                  variante={usuario.activo ? 'peligro' : 'principal'}
                  disabled={ocupado}
                  onClick={() => void alternarActivo(usuario)}
                >
                  {usuario.activo ? 'Desactivar' : 'Activar'}
                </Boton>
              </div>
            </div>
          </li>
        ))}
        {usuarios.length === 0 && !ocupado && (
          <li className="text-cuerpo text-desvaida">
            Aún no hay usuarios registrados en SuitPay.
          </li>
        )}
      </ul>

      <form
        className="flex flex-col gap-3 rounded-3xl border border-borde bg-papel p-6"
        onSubmit={(evento) => {
          evento.preventDefault()
          setOcupado(true)
          void registrarDispositivoYapeFn({ data: { deviceId } })
            .then((respuesta) => {
              if (respuesta.ok !== true) {
                avisar(
                  'error',
                  respuesta.error?.mensaje ??
                    'No se pudo registrar el dispositivo Yape.',
                )
                return
              }
              const resultado = respuesta.resultado as
                | { token?: unknown }
                | undefined
              const token =
                resultado && typeof resultado.token === 'string'
                  ? resultado.token
                  : null
              setTokenDispositivo(token)
              avisar(
                'exito',
                'Dispositivo registrado. Copia el token ahora: no se vuelve a mostrar.',
              )
            })
            .finally(() => setOcupado(false)) // pragma: allowlist secret
        }}
      >
        <h2 className="text-cuerpo font-bold">Listener Yape</h2>
        <p className="text-sm text-desvaida">
          El webhook es POST /api/yape/ingest. El token en claro solo aparece
          una vez.
        </p>
        <div>
          <Etiqueta htmlFor="device-id">Id del dispositivo</Etiqueta>
          <Campo
            id="device-id"
            value={deviceId}
            onChange={(e) => setDeviceId(e.target.value)}
            disabled={ocupado}
          />
        </div>
        <Boton type="submit" variante="secundario" disabled={ocupado}>
          Registrar dispositivo
        </Boton>
        {tokenDispositivo ? (
          <p className="break-all font-mono text-sm" role="status">
            {tokenDispositivo}
          </p>
        ) : null}
      </form>
    </div>
  )
}
