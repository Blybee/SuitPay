import { readFileSync } from 'node:fs'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

/**
 * Pruebas de las reglas de seguridad contra el emulador.
 *
 * Son obligatorias por la constitución porque protegen operaciones con efecto
 * tributario. La afirmación que sostienen es fuerte: **no existe camino desde
 * ningún cliente, con ningún rol, para escribir un comprobante o mover un
 * correlativo.** Sin esa garantía, la protección contra el duplicado y la
 * integridad de la numeración serían convenciones del cliente en lugar de
 * propiedades del sistema, y un navegador con las herramientas de desarrollo
 * abiertas bastaría para inventar un comprobante.
 */

const EMULADOR = { host: '127.0.0.1', puerto: 8080 }

/**
 * ¿Está el emulador escuchando?
 *
 * El emulador necesita Java, que no está instalado en todas las máquinas donde se
 * trabaja este proyecto (T022). Sin esta comprobación, la suite entera se cae con
 * un `ECONNREFUSED` y deja la salida de las pruebas en rojo permanente; y una
 * salida que siempre está en rojo es una salida que se deja de leer, así que una
 * regresión de verdad en el dominio pasaría desapercibida.
 *
 * Saltar sí, callar no: el aviso de abajo tiene que salir por consola, porque
 * estas son las pruebas que sostienen que un comprobante no se puede escribir
 * desde un navegador, y no verificarlas es un riesgo que merece ser dicho en voz
 * alta y no un silencio cómodo.
 */
async function emuladorEscuchando(): Promise<boolean> {
  try {
    await fetch(`http://${EMULADOR.host}:${EMULADOR.puerto}/`)
    return true
  } catch {
    return false
  }
}

const hayEmulador = await emuladorEscuchando()

if (!hayEmulador) {
  console.warn(
    '\n  AVISO: las reglas de seguridad NO se verificaron.\n' +
      `  No hay emulador de Firestore en ${EMULADOR.host}:${EMULADOR.puerto}.\n` +
      '  Requiere Java. Arráncalo con: npm run emuladores\n',
  )
}

const describeConEmulador = describe.skipIf(!hayEmulador)

let entorno: RulesTestEnvironment

const VENDEDOR = { rol: 'vendedor', activo: true }
const OTRO_VENDEDOR = { rol: 'vendedor', activo: true }
const ADMINISTRADOR = { rol: 'administrador', activo: true }
const JEFE = { rol: 'jefe', activo: true }
const VENDEDOR_DESACTIVADO = { rol: 'vendedor', activo: false }

function comprobanteDeEjemplo() {
  return {
    estado: 'aceptado',
    tipoDocumento: 'boleta',
    serie: 'B001',
    numero: 1,
    total: 12_300,
    vendedorId: 'vendedor-1',
    lineas: [],
  }
}

beforeAll(async () => {
  if (!hayEmulador) return
  entorno = await initializeTestEnvironment({
    projectId: 'demo-suitpay',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host: EMULADOR.host,
      port: EMULADOR.puerto,
    },
  })
})

afterAll(async () => {
  if (!hayEmulador) return
  await entorno.cleanup()
})

beforeEach(async () => {
  if (!hayEmulador) return
  await entorno.clearFirestore()

  // Se siembra con las reglas desactivadas: es el papel del backend, que
  // escribe con privilegios administrativos y no está sujeto a estas reglas.
  await entorno.withSecurityRulesDisabled(async (contexto) => {
    const bd = contexto.firestore()
    await setDoc(doc(bd, 'catalogo/actual'), { version: 1, productos: [] })
    await setDoc(doc(bd, 'indices/clientes'), { version: 1, clientes: [] })
    await setDoc(doc(bd, 'indices/transportistas'), {
      version: 1,
      transportistas: [],
    })
    await setDoc(doc(bd, 'config/parametros'), {
      umbralIdentificacionBoleta: 70_000,
      ventanaAnulacion: 'mismo_dia',
      formatoImpresionPorDefecto: 'a4',
    })
    await setDoc(
      doc(bd, 'comprobantes/clave-existente'),
      comprobanteDeEjemplo(),
    )
    await setDoc(doc(bd, 'series/serie-1'), {
      serie: 'B001',
      tipoDocumento: 'boleta',
      vendedorId: 'vendedor-1',
      numeroInicial: 1,
      ultimoNumero: 7,
      ultimoNumeroConfirmado: 7,
      activa: true,
    })
    await setDoc(doc(bd, 'cotizaciones/cot-de-otro'), {
      numero: 42,
      estado: 'pendiente',
      canal: 'general',
      cliente: null,
      lineas: [],
      total: 5000,
      creadoPor: 'vendedor-2',
      creadoEn: serverTimestamp(),
    })
    await setDoc(doc(bd, 'usuarios/vendedor-1'), {
      nombre: 'Vendedor Uno',
      rol: 'vendedor',
      activo: true,
      seriesAsignadas: ['serie-1'],
    })
  })
})

function comoVendedor() {
  return entorno.authenticatedContext('vendedor-1', VENDEDOR).firestore()
}

function comoOtroVendedor() {
  return entorno.authenticatedContext('vendedor-2', OTRO_VENDEDOR).firestore()
}

function comoAdministrador() {
  return entorno.authenticatedContext('admin-1', ADMINISTRADOR).firestore()
}

function comoJefe() {
  return entorno.authenticatedContext('jefe-1', JEFE).firestore()
}

function comoDesactivado() {
  return entorno
    .authenticatedContext('vendedor-3', VENDEDOR_DESACTIVADO)
    .firestore()
}

// ---------------------------------------------------------------------------

describeConEmulador(
  'comprobantes: la restricción más importante del sistema',
  () => {
    it('un vendedor NO puede crear un comprobante', async () => {
      await assertFails(
        setDoc(
          doc(comoVendedor(), 'comprobantes/inventado'),
          comprobanteDeEjemplo(),
        ),
      )
    })

    it('un vendedor NO puede declarar aceptado un comprobante', async () => {
      await assertFails(
        updateDoc(doc(comoVendedor(), 'comprobantes/clave-existente'), {
          estado: 'aceptado',
        }),
      )
    })

    it('un vendedor NO puede borrar un comprobante', async () => {
      await assertFails(
        deleteDoc(doc(comoVendedor(), 'comprobantes/clave-existente')),
      )
    })

    it('EL ADMINISTRADOR TAMPOCO puede crear un comprobante', async () => {
      // Es el caso que hace falta comprobar explícitamente. Lo natural al escribir
      // reglas es conceder al administrador todo lo que se niega al vendedor, y
      // aquí eso sería un agujero: el correlativo y la clave de idempotencia no
      // admiten un actor privilegiado en el cliente, solo el backend en transacción.
      await assertFails(
        setDoc(
          doc(comoAdministrador(), 'comprobantes/inventado-por-admin'),
          comprobanteDeEjemplo(),
        ),
      )
    })

    it('EL ADMINISTRADOR TAMPOCO puede modificar un comprobante', async () => {
      await assertFails(
        updateDoc(doc(comoAdministrador(), 'comprobantes/clave-existente'), {
          total: 1,
        }),
      )
    })

    it('el jefe tampoco', async () => {
      await assertFails(
        setDoc(
          doc(comoJefe(), 'comprobantes/inventado-por-jefe'),
          comprobanteDeEjemplo(),
        ),
      )
    })

    it('cualquiera del personal puede leerlos', async () => {
      await assertSucceeds(
        getDoc(doc(comoVendedor(), 'comprobantes/clave-existente')),
      )
      await assertSucceeds(
        getDoc(doc(comoJefe(), 'comprobantes/clave-existente')),
      )
    })
  },
)

describeConEmulador(
  'series: el contador no lo toca nadie desde el cliente',
  () => {
    it('un vendedor NO puede incrementar el contador de su serie', async () => {
      await assertFails(
        updateDoc(doc(comoVendedor(), 'series/serie-1'), { ultimoNumero: 8 }),
      )
    })

    it('EL ADMINISTRADOR TAMPOCO puede tocar el contador', async () => {
      // Escribirlo permitiría reservar o repetir numeración.
      await assertFails(
        updateDoc(doc(comoAdministrador(), 'series/serie-1'), {
          ultimoNumero: 99,
        }),
      )
    })

    it('el administrador sí puede desactivar una serie', async () => {
      await assertSucceeds(
        updateDoc(doc(comoAdministrador(), 'series/serie-1'), {
          activa: false,
        }),
      )
    })

    it('un vendedor lee su propia serie', async () => {
      await assertSucceeds(getDoc(doc(comoVendedor(), 'series/serie-1')))
    })

    it('un vendedor NO lee la serie de otro', async () => {
      await assertFails(getDoc(doc(comoOtroVendedor(), 'series/serie-1')))
    })
  },
)

describeConEmulador('cotizaciones', () => {
  it('un vendedor NO puede marcar una cotización como convertida', async () => {
    await assertFails(
      updateDoc(doc(comoVendedor(), 'cotizaciones/cot-de-otro'), {
        estado: 'convertida',
      }),
    )
  })

  it('un vendedor NO puede escribir campos retirados (comprobanteId)', async () => {
    await assertFails(
      updateDoc(doc(comoVendedor(), 'cotizaciones/cot-de-otro'), {
        comprobanteId: 'inventado',
      }),
    )
  })

  it('un vendedor recupera la cotización de otro vendedor (FR-017)', async () => {
    await assertSucceeds(
      getDoc(doc(comoVendedor(), 'cotizaciones/cot-de-otro')),
    )
  })

  it('un vendedor crea una cotización de Lampa y no puede cambiarle el local', async () => {
    const referencia = doc(comoVendedor(), 'cotizaciones/con-local')
    await assertSucceeds(
      setDoc(referencia, {
        numero: 44,
        estado: 'pendiente',
        canal: 'general',
        cliente: null,
        lineas: [],
        total: 1000,
        generacionPedido: 0,
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp(),
        local: 'lampa',
        establecimientoId: 'est-lampa',
      }),
    )
    await assertFails(updateDoc(referencia, { local: 'paruro' }))
    await assertSucceeds(
      updateDoc(referencia, {
        total: 2000,
        actualizadoEn: serverTimestamp(),
      }),
    )
    const leida = await getDoc(referencia)
    expect(leida.data()?.local).toBe('lampa')
    expect(leida.data()?.establecimientoId).toBe('est-lampa')
  })

  it('rechaza un local que no es Lampa ni Paruro', async () => {
    await assertFails(
      setDoc(doc(comoVendedor(), 'cotizaciones/local-ajeno'), {
        numero: 46,
        estado: 'pendiente',
        canal: 'general',
        cliente: null,
        lineas: [],
        total: 1000,
        generacionPedido: 0,
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp(),
        local: 'lima',
        establecimientoId: 'est-lima',
      }),
    )
  })

  it('un vendedor crea una cotización propia y pendiente', async () => {
    await assertSucceeds(
      setDoc(doc(comoVendedor(), 'cotizaciones/nueva'), {
        numero: 43,
        estado: 'pendiente',
        canal: 'general',
        cliente: null,
        lineas: [],
        total: 1000,
        generacionPedido: 0,
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp(),
      }),
    )
  })

  it('un vendedor NO puede crear una cotización con generación distinta de 0', async () => {
    await assertFails(
      setDoc(doc(comoVendedor(), 'cotizaciones/generacion-inventada'), {
        numero: 45,
        estado: 'pendiente',
        canal: 'general',
        cliente: null,
        lineas: [],
        total: 1000,
        generacionPedido: 1,
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp(),
      }),
    )
  })

  it('un vendedor NO puede cambiar la generación de una cotización pendiente', async () => {
    await assertFails(
      updateDoc(doc(comoVendedor(), 'cotizaciones/cot-de-otro'), {
        generacionPedido: 1,
      }),
    )
  })

  it('un vendedor NO puede crear una cotización a nombre de otro', async () => {
    await assertFails(
      setDoc(doc(comoVendedor(), 'cotizaciones/suplantada'), {
        numero: 44,
        estado: 'pendiente',
        canal: 'general',
        cliente: null,
        lineas: [],
        total: 1000,
        creadoPor: 'vendedor-2',
        creadoEn: serverTimestamp(),
      }),
    )
  })

  it('un vendedor puede borrar una cotización pendiente de otro (FR-019a)', async () => {
    await assertSucceeds(
      deleteDoc(doc(comoVendedor(), 'cotizaciones/cot-de-otro')),
    )
  })
})

describeConEmulador('usuarios', () => {
  it('un vendedor NO puede ascenderse a administrador', async () => {
    await assertFails(
      updateDoc(doc(comoVendedor(), 'usuarios/vendedor-1'), {
        rol: 'administrador',
      }),
    )
  })

  it('un vendedor NO puede reactivarse', async () => {
    await assertFails(
      updateDoc(doc(comoDesactivado(), 'usuarios/vendedor-3'), {
        activo: true,
      }),
    )
  })

  it('un vendedor lee su propio documento', async () => {
    await assertSucceeds(getDoc(doc(comoVendedor(), 'usuarios/vendedor-1')))
  })

  it('un vendedor NO lee el documento de otro', async () => {
    await assertFails(getDoc(doc(comoOtroVendedor(), 'usuarios/vendedor-1')))
  })
})

describeConEmulador(
  'un vendedor desactivado no puede escribir nada (FR-003)',
  () => {
    it('ni crear un cliente', async () => {
      await assertFails(
        setDoc(doc(comoDesactivado(), 'clientes/20123456789'), {
          tipoDocumento: 'RUC',
          numeroDocumento: '20123456789',
          denominacion: 'Ferretería Ejemplo',
          creadoPor: 'vendedor-3',
          creadoEn: serverTimestamp(),
        }),
      )
    })

    it('ni crear una cotización', async () => {
      await assertFails(
        setDoc(doc(comoDesactivado(), 'cotizaciones/de-desactivado'), {
          numero: 50,
          estado: 'pendiente',
          canal: 'general',
          cliente: null,
          lineas: [],
          total: 100,
          creadoPor: 'vendedor-3',
          creadoEn: serverTimestamp(),
        }),
      )
    })
  },
)

describeConEmulador('clientes', () => {
  it('un vendedor crea un cliente con forma válida', async () => {
    await assertSucceeds(
      setDoc(doc(comoVendedor(), 'clientes/20123456789'), {
        tipoDocumento: 'RUC',
        numeroDocumento: '20123456789',
        denominacion: 'Ferretería Ejemplo',
        direccion: 'Av. Ejemplo 123',
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
      }),
    )
  })

  it('el identificador del documento tiene que coincidir con el número', async () => {
    await assertFails(
      setDoc(doc(comoVendedor(), 'clientes/20123456789'), {
        tipoDocumento: 'RUC',
        numeroDocumento: '99999999999',
        denominacion: 'Ferretería Ejemplo',
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
      }),
    )
  })

  it('se rechaza un campo no previsto, para que la forma no derive', async () => {
    await assertFails(
      setDoc(doc(comoVendedor(), 'clientes/20123456789'), {
        tipoDocumento: 'RUC',
        numeroDocumento: '20123456789',
        denominacion: 'Ferretería Ejemplo',
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
        descuentoEspecial: 0.5,
      }),
    )
  })

  it('un vendedor NO puede editar un cliente ya registrado', async () => {
    await entorno.withSecurityRulesDisabled(async (contexto) => {
      await setDoc(doc(contexto.firestore(), 'clientes/20999999999'), {
        tipoDocumento: 'RUC',
        numeroDocumento: '20999999999',
        denominacion: 'Original',
        creadoPor: 'vendedor-2',
      })
    })

    await assertFails(
      updateDoc(doc(comoVendedor(), 'clientes/20999999999'), {
        denominacion: 'Cambiado',
      }),
    )
  })

  it('nadie puede borrar un cliente', async () => {
    await assertFails(
      deleteDoc(doc(comoAdministrador(), 'clientes/20999999999')),
    )
  })
})

describeConEmulador('transportistas', () => {
  it('un vendedor crea un transportista con forma válida', async () => {
    await assertSucceeds(
      setDoc(doc(comoVendedor(), 'transportistas/20123456789'), {
        tipoDocumento: 'RUC',
        numeroDocumento: '20123456789',
        denominacion: 'Transportes Demo',
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
      }),
    )
  })

  it('un vendedor NO escribe el índice de transportistas', async () => {
    await assertFails(
      setDoc(doc(comoVendedor(), 'indices/transportistas'), {
        version: 2,
        transportistas: [],
      }),
    )
  })

  it('un vendedor lee el maestro y el índice', async () => {
    await entorno.withSecurityRulesDisabled(async (contexto) => {
      await setDoc(doc(contexto.firestore(), 'transportistas/20999999999'), {
        tipoDocumento: 'RUC',
        numeroDocumento: '20999999999',
        denominacion: 'Sembrado',
        creadoPor: 'backend',
        creadoEn: serverTimestamp(),
      })
    })
    await assertSucceeds(
      getDoc(doc(comoVendedor(), 'transportistas/20999999999')),
    )
    await assertSucceeds(getDoc(doc(comoVendedor(), 'indices/transportistas')))
  })
})

describeConEmulador('instantáneas de solo lectura', () => {
  it('un vendedor lee el catálogo, el índice de clientes y los parámetros', async () => {
    const bd = comoVendedor()
    await assertSucceeds(getDoc(doc(bd, 'catalogo/actual')))
    await assertSucceeds(getDoc(doc(bd, 'indices/clientes')))
    await assertSucceeds(getDoc(doc(bd, 'config/parametros')))
  })

  it('nadie las escribe desde el cliente, ni el administrador', async () => {
    await assertFails(
      setDoc(doc(comoAdministrador(), 'catalogo/actual'), { version: 2 }),
    )
    await assertFails(
      setDoc(doc(comoAdministrador(), 'config/parametros'), {
        umbralIdentificacionBoleta: 1,
      }),
    )
  })
})

describeConEmulador('inventario orientativo', () => {
  it('el personal lee inventario/{codigo} y nadie escribe desde el cliente', async () => {
    await entorno.withSecurityRulesDisabled(async (contexto) => {
      await setDoc(doc(contexto.firestore(), 'inventario/TUB-1-2'), {
        codigo: 'TUB-1-2',
        cantidad: 10,
        maximo: 10,
        alerta: false,
        actualizadoPor: 'admin',
        actualizadoEn: serverTimestamp(),
      })
    })
    await assertSucceeds(getDoc(doc(comoVendedor(), 'inventario/TUB-1-2')))
    await assertSucceeds(getDoc(doc(comoJefe(), 'inventario/TUB-1-2')))
    await assertFails(
      setDoc(doc(comoAdministrador(), 'inventario/TUB-1-2'), {
        cantidad: 99,
      }),
    )
    await assertFails(
      setDoc(doc(comoVendedor(), 'inventario/NUEVO'), {
        codigo: 'NUEVO',
        cantidad: 1,
      }),
    )
  })
})

describeConEmulador('lista de requerimiento', () => {
  it('un vendedor escribe y lee la de su día', async () => {
    await assertSucceeds(
      setDoc(
        doc(
          comoVendedor(),
          'listasRequerimiento/vendedor-1/diasLista/2026-08-27',
        ),
        {
          vendedorId: 'vendedor-1',
          fecha: '2026-08-27',
          lineas: [
            {
              id: 'l1',
              codigo: 'C01',
              descripcion: 'CODO FG 1/2',
              cantidad: 1,
              urgencia: 'normal',
            },
          ],
          actualizadoEn: serverTimestamp(),
          caducaEn: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      ),
    )
    await assertSucceeds(
      getDoc(
        doc(
          comoVendedor(),
          'listasRequerimiento/vendedor-1/diasLista/2026-08-27',
        ),
      ),
    )
  })

  it('el id del día debe ser una fecha', async () => {
    await assertFails(
      setDoc(
        doc(
          comoVendedor(),
          'listasRequerimiento/vendedor-1/diasLista/no-fecha',
        ),
        {
          vendedorId: 'vendedor-1',
          lineas: [],
          actualizadoEn: serverTimestamp(),
          caducaEn: new Date(Date.now() + 1000),
        },
      ),
    )
  })

  it('un vendedor NO lee la lista de otro', async () => {
    await entorno.withSecurityRulesDisabled(async (contexto) => {
      await setDoc(
        doc(
          contexto.firestore(),
          'listasRequerimiento/vendedor-2/diasLista/2026-08-27',
        ),
        {
          vendedorId: 'vendedor-2',
          fecha: '2026-08-27',
          lineas: [],
          actualizadoEn: serverTimestamp(),
          caducaEn: new Date(Date.now() + 1000),
        },
      )
    })
    await assertFails(
      getDoc(
        doc(
          comoVendedor(),
          'listasRequerimiento/vendedor-2/diasLista/2026-08-27',
        ),
      ),
    )
  })

  it('un vendedor NO escribe la lista de otro', async () => {
    await assertFails(
      setDoc(
        doc(
          comoVendedor(),
          'listasRequerimiento/vendedor-2/diasLista/2026-08-27',
        ),
        {
          vendedorId: 'vendedor-1',
          fecha: '2026-08-27',
          lineas: [],
          actualizadoEn: serverTimestamp(),
          caducaEn: new Date(Date.now() + 1000),
        },
      ),
    )
  })
})

describeConEmulador('vecino: alias y teléfono editables', () => {
  it('un vendedor crea una cotización de vecino con teléfono y cambia el alias', async () => {
    await assertSucceeds(
      setDoc(doc(comoVendedor(), 'cotizaciones/vecino-1'), {
        numero: 90,
        estado: 'pendiente',
        canal: 'vecino',
        aliasVecino: 'wilmer',
        telefonoVecino: '987654321',
        cliente: null,
        lineas: [],
        total: 0,
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp(),
      }),
    )
    await assertSucceeds(
      updateDoc(doc(comoVendedor(), 'cotizaciones/vecino-1'), {
        aliasVecino: 'wilmer-2',
        telefonoVecino: '912345678',
      }),
    )
  })

  it('un vendedor añade teléfono a un vecino creado sin ese campo', async () => {
    await assertSucceeds(
      setDoc(doc(comoVendedor(), 'cotizaciones/vecino-sin-tel'), {
        numero: 91,
        estado: 'pendiente',
        canal: 'vecino',
        aliasVecino: 'ana',
        cliente: {
          tipoDocumento: 'DNI',
          numeroDocumento: '12345678',
          denominacion: 'Ana',
        },
        lineas: [],
        total: 0,
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp(),
      }),
    )
    await assertSucceeds(
      updateDoc(doc(comoVendedor(), 'cotizaciones/vecino-sin-tel'), {
        telefonoVecino: '987654321',
      }),
    )
  })

  it('un vendedor cambia el cliente embebido sin tocar el resto', async () => {
    await assertSucceeds(
      setDoc(doc(comoVendedor(), 'cotizaciones/vecino-cliente'), {
        numero: 92,
        estado: 'pendiente',
        canal: 'vecino',
        aliasVecino: 'luis',
        cliente: {
          tipoDocumento: 'RUC',
          numeroDocumento: '20123456789',
          denominacion: 'Ferretería Luis',
        },
        lineas: [],
        total: 0,
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp(),
      }),
    )
    await assertSucceeds(
      updateDoc(doc(comoVendedor(), 'cotizaciones/vecino-cliente'), {
        cliente: {
          tipoDocumento: 'DNI',
          numeroDocumento: '87654321',
          denominacion: 'Luis DNI',
        },
      }),
    )
  })

  it('un vecino con campos residuales aún admite teléfono', async () => {
    await entorno.withSecurityRulesDisabled(async (contexto) => {
      await setDoc(doc(contexto.firestore(), 'cotizaciones/vecino-legacy'), {
        numero: 93,
        estado: 'pendiente',
        canal: 'vecino',
        aliasVecino: 'rosa',
        cliente: null,
        lineas: [],
        total: 0,
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp(),
        restoLegacy: true,
      })
    })
    await assertSucceeds(
      updateDoc(doc(comoVendedor(), 'cotizaciones/vecino-legacy'), {
        telefonoVecino: '987654321',
      }),
    )
  })

  it('un vecino legado admite líneas, diaCivilLineas y totalDeudas', async () => {
    await entorno.withSecurityRulesDisabled(async (contexto) => {
      await setDoc(doc(contexto.firestore(), 'cotizaciones/vecino-lineas'), {
        numero: 95,
        estado: 'pendiente',
        canal: 'vecino',
        aliasVecino: 'hugo',
        cliente: null,
        lineas: [],
        total: 0,
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp(),
      })
    })
    await assertSucceeds(
      updateDoc(doc(comoVendedor(), 'cotizaciones/vecino-lineas'), {
        lineas: [
          {
            codigo: 'TUB',
            descripcion: 'Tubo',
            unidad: 'UND',
            cantidad: 1,
            precio: 1250,
          },
        ],
        total: 1250,
        diaCivilLineas: '2026-09-17',
        totalDeudas: 0,
      }),
    )
    await assertSucceeds(
      updateDoc(doc(comoVendedor(), 'cotizaciones/vecino-lineas'), {
        lineas: [
          {
            codigo: 'TUB',
            descripcion: 'Tubo',
            unidad: 'UND',
            cantidad: 2,
            precio: 1250,
          },
        ],
        total: 2500,
      }),
    )
  })
})

describeConEmulador('deudas de vecino', () => {
  it('un vendedor crea y borra un día de deuda', async () => {
    await assertSucceeds(
      setDoc(doc(comoVendedor(), 'cotizaciones/vecino-deuda'), {
        numero: 93,
        estado: 'pendiente',
        canal: 'vecino',
        aliasVecino: 'rosa',
        cliente: null,
        lineas: [],
        total: 0,
        totalDeudas: 0,
        diaCivilLineas: '2026-09-14',
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp(),
      }),
    )
    await assertSucceeds(
      setDoc(
        doc(
          comoVendedor(),
          'cotizaciones/vecino-deuda/deudasPorDia/2026-09-13',
        ),
        {
          fecha: '2026-09-13',
          lineas: [
            {
              codigo: 'TUB',
              descripcion: 'Tubo',
              unidad: 'UND',
              cantidad: 1,
              precio: 100,
            },
          ],
          total: 100,
          generacion: 0,
        },
      ),
    )
    await assertSucceeds(
      updateDoc(doc(comoVendedor(), 'cotizaciones/vecino-deuda'), {
        totalDeudas: 100,
      }),
    )
    await assertFails(
      updateDoc(
        doc(
          comoVendedor(),
          'cotizaciones/vecino-deuda/deudasPorDia/2026-09-13',
        ),
        { generacion: 1 },
      ),
    )
    await assertSucceeds(
      deleteDoc(
        doc(
          comoVendedor(),
          'cotizaciones/vecino-deuda/deudasPorDia/2026-09-13',
        ),
      ),
    )
  })

  it('un jefe lee deudas pero no escribe', async () => {
    await entorno.withSecurityRulesDisabled(async (contexto) => {
      await setDoc(doc(contexto.firestore(), 'cotizaciones/vecino-jefe'), {
        numero: 94,
        estado: 'pendiente',
        canal: 'vecino',
        aliasVecino: 'luis',
        cliente: null,
        lineas: [],
        total: 0,
        creadoPor: 'vendedor-1',
        creadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp(),
      })
      await setDoc(
        doc(
          contexto.firestore(),
          'cotizaciones/vecino-jefe/deudasPorDia/2026-09-13',
        ),
        {
          fecha: '2026-09-13',
          lineas: [],
          total: 0,
          generacion: 0,
        },
      )
    })
    await assertSucceeds(
      getDoc(
        doc(comoJefe(), 'cotizaciones/vecino-jefe/deudasPorDia/2026-09-13'),
      ),
    )
    await assertFails(
      deleteDoc(
        doc(comoJefe(), 'cotizaciones/vecino-jefe/deudasPorDia/2026-09-13'),
      ),
    )
  })
})

describeConEmulador('fichajes: solo el jefe lee y nadie escribe', () => {
  it('el jefe lee un fichaje; un vendedor no, y el cliente no escribe', async () => {
    await entorno.withSecurityRulesDisabled(async (contexto) => {
      await setDoc(doc(contexto.firestore(), 'fichajes/entrada-1'), {
        nombre: 'Ana López',
        estadoSolicitud: 'pendiente',
      })
    })
    await assertSucceeds(getDoc(doc(comoJefe(), 'fichajes/entrada-1')))
    await assertFails(getDoc(doc(comoVendedor(), 'fichajes/entrada-1')))
    await assertFails(
      setDoc(doc(comoJefe(), 'fichajes/inventado'), { nombre: 'Nadie' }),
    )
    await assertFails(
      setDoc(doc(comoVendedor(), 'fichajeReservas/candado'), {
        fichajeId: 'x',
      }),
    )
  })
})

describeConEmulador('la regla por defecto niega', () => {
  it('una colección no prevista es inaccesible', async () => {
    await assertFails(getDoc(doc(comoVendedor(), 'coleccion-inventada/algo')))
    await assertFails(
      setDoc(doc(comoAdministrador(), 'coleccion-inventada/algo'), { a: 1 }),
    )
  })
})

describeConEmulador(
  'ventas históricas: leen admin y jefe, nadie escribe',
  () => {
    it('el administrador y el jefe leen un mes; el vendedor no, y nadie lo escribe', async () => {
      await entorno.withSecurityRulesDisabled(async (contexto) => {
        await setDoc(
          doc(contexto.firestore(), 'ventas_historicas/paruro_2024-01'),
          {
            local: 'paruro',
            periodo: '2024-01',
            filas: '20240115|F/V01|B003|1|0|0|1|0|1|0|0|0',
            clientes: ['ACME'],
          },
        )
        await setDoc(
          doc(contexto.firestore(), 'resumenes_ventas_historicas/paruro_2024'),
          { local: 'paruro', anio: 2024 },
        )
      })
      await assertSucceeds(
        getDoc(doc(comoAdministrador(), 'ventas_historicas/paruro_2024-01')),
      )
      await assertSucceeds(
        getDoc(doc(comoJefe(), 'resumenes_ventas_historicas/paruro_2024')),
      )
      await assertFails(
        getDoc(doc(comoVendedor(), 'ventas_historicas/paruro_2024-01')),
      )
      await assertFails(
        setDoc(doc(comoAdministrador(), 'ventas_historicas/paruro_2024-02'), {
          local: 'paruro',
        }),
      )
      await assertFails(
        setDoc(doc(comoJefe(), 'ventas_historicas/paruro_2024-02'), {
          local: 'paruro',
        }),
      )
    })
  },
)
