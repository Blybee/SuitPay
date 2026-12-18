import { describe, expect, it } from 'vitest'
import {
  armarMes,
  convertirTardanzas,
  ENCABEZADO_CSV_FICHAJE,
  esDomingoEnLima,
  estadoAlAprobar,
  estadoPorHoraDeEntrada,
  filtrarFichajesPorSucursal,
  gruposDesdeHorario,
  horaDeEntradaDe,
  horariosDesde,
  indiceDeSemanaEnLima,
  instanteDesdeFechaHoraLima,
  lineaDeCsvFichaje,
  minutosDeHora,
  minutosDelDiaEnLima,
  nombreParaMostrar,
  sucursalDeFichaje,
  textoDeCorte,
  textoDeMinutos,
  tipoDeSolicitudGuardado,
  tipoDeSolicitudPorHora,
  totalesDeCeldas,
} from '#/domain/fichaje/reglas.ts'

describe('salida desde las 20:00 en Lima', () => {
  it('19:59 es entrada y 20:00 ya es salida', () => {
    const antes = new Date('2026-06-15T19:59:59-05:00')
    const enPunto = new Date('2026-06-15T20:00:00-05:00')

    expect(minutosDelDiaEnLima(antes)).toBe(19 * 60 + 59)
    expect(tipoDeSolicitudPorHora(antes)).toBe('entrada')
    expect(minutosDelDiaEnLima(enPunto)).toBe(20 * 60)
    expect(tipoDeSolicitudPorHora(enPunto)).toBe('salida')
    expect(tipoDeSolicitudGuardado(undefined)).toBe('entrada')
    expect(tipoDeSolicitudGuardado('salida')).toBe('salida')
  })

  it('el CSV conserva las tres columnas viejas y agrega las horas al final', () => {
    expect(ENCABEZADO_CSV_FICHAJE).toBe(
      'trabajador,dia,estado,hora_entrada,hora_salida',
    )
    expect(
      lineaDeCsvFichaje({
        trabajador: 'Ana Quispe',
        dia: '2026-06-15',
        estado: 'presente',
        horaEntrada: '10:04',
        horaSalida: '20:12',
      }),
    ).toBe('Ana Quispe,2026-06-15,presente,10:04,20:12')
    expect(
      lineaDeCsvFichaje({
        trabajador: 'Mia Rios',
        dia: '2026-06-15',
        estado: 'salida',
        horaEntrada: null,
        horaSalida: '20:30',
      }),
    ).toBe('Mia Rios,2026-06-15,salida,,20:30')
  })
})

describe('ventana de entrada en Lima', () => {
  it('las 10:15 siguen siendo presente y las 10:16 ya son tardanza', () => {
    const enPunto = new Date('2026-09-26T15:00:00Z')
    const limite = new Date('2026-09-26T15:15:00Z')
    const tarde = new Date('2026-09-26T15:16:00Z')

    expect(minutosDelDiaEnLima(enPunto)).toBe(10 * 60)
    expect(estadoPorHoraDeEntrada(enPunto)).toBe('presente')
    expect(estadoPorHoraDeEntrada(limite)).toBe('presente')
    expect(estadoPorHoraDeEntrada(tarde)).toBe('tardanza')
  })

  it('una hora de la madrugada, antes de la tolerancia, es presente', () => {
    expect(estadoPorHoraDeEntrada(new Date('2026-09-26T11:00:00Z'))).toBe(
      'presente',
    )
  })

  it('una hora de entrada distinta mueve la tolerancia 15 minutos', () => {
    const enPunto = new Date('2026-09-26T14:00:00Z')
    const limite = new Date('2026-09-26T14:15:00Z')
    const tarde = new Date('2026-09-26T14:16:00Z')

    expect(estadoPorHoraDeEntrada(enPunto, 9 * 60)).toBe('presente')
    expect(estadoPorHoraDeEntrada(limite, 9 * 60)).toBe('presente')
    expect(estadoPorHoraDeEntrada(tarde, 9 * 60)).toBe('tardanza')
    expect(minutosDeHora('09:00')).toBe(9 * 60)
    expect(minutosDeHora('24:00')).toBeNull()
    expect(textoDeMinutos(10 * 60 + 15)).toBe('10:15')
  })

  it('el sábado 26 de septiembre usa su hora y el resto vuelve a las 10:00', () => {
    const sabado = new Date('2026-09-26T15:00:00Z')
    expect(indiceDeSemanaEnLima(sabado)).toBe(5)

    const horarios = horariosDesde({
      ana: '09:00',
      leo: { '5': '08:30', '0': '11:00', '9': 'no' },
      mal: 'tarde',
    })
    expect(horarios['ana']?.['0']).toBe('09:00')
    expect(horarios['ana']?.['5']).toBe('09:00')
    expect(horaDeEntradaDe(horarios, 'ana', 5)).toBe(9 * 60)
    expect(horaDeEntradaDe(horarios, 'leo', 5)).toBe(8 * 60 + 30)
    expect(horaDeEntradaDe(horarios, 'leo', 1)).toBe(10 * 60)
    expect(horaDeEntradaDe({}, 'ana', 0)).toBe(10 * 60)
    expect(horarios['mal']).toBeUndefined()
    expect(gruposDesdeHorario(horarios['leo'])).toEqual([
      { hora: '11:00', dias: [0] },
      { hora: '10:00', dias: [1, 2, 3, 4] },
      { hora: '08:30', dias: [5] },
    ])
  })
})

describe('semana laboral lunes a sábado', () => {
  it('el domingo 27 de septiembre de 2026 es el único día libre de ese fin de semana', () => {
    expect(esDomingoEnLima('2026-09-26')).toBe(false)
    expect(esDomingoEnLima('2026-09-27')).toBe(true)
  })
})

describe('tolerancia por sucursal', () => {
  it('en Lampa las 10:15 siguen siendo presente y las 10:16 ya son tardanza', () => {
    const limite = new Date('2026-09-26T15:15:00Z')
    const tarde = new Date('2026-09-26T15:16:00Z')

    expect(textoDeCorte('lampa')).toBe('10:15')
    expect(estadoPorHoraDeEntrada(limite, 10 * 60, 'lampa')).toBe('presente')
    expect(estadoPorHoraDeEntrada(tarde, 10 * 60, 'lampa')).toBe('tardanza')
  })

  it('en Paruro las 10:30 siguen siendo presente y las 10:31 ya son tardanza', () => {
    const antes = new Date('2026-09-26T14:50:00Z')
    const limite = new Date('2026-09-26T15:30:00Z')
    const tarde = new Date('2026-09-26T15:31:00Z')

    expect(minutosDelDiaEnLima(limite)).toBe(10 * 60 + 30)
    expect(textoDeCorte('paruro')).toBe('10:30')
    expect(estadoPorHoraDeEntrada(antes, 10 * 60, 'paruro')).toBe('presente')
    expect(estadoPorHoraDeEntrada(limite, 10 * 60, 'paruro')).toBe('presente')
    expect(estadoPorHoraDeEntrada(tarde, 10 * 60, 'paruro')).toBe('tardanza')
  })

  it('un horario personalizado suma 30 minutos en Paruro y 15 en Lampa', () => {
    const horarios = horariosDesde({ ana: '09:00' })
    const lunes = 0
    const horaParuro = horaDeEntradaDe(horarios, 'ana', lunes, 'paruro')
    const horaLampa = horaDeEntradaDe(horarios, 'ana', lunes, 'lampa')
    const limiteParuro = new Date('2026-09-21T14:30:00Z')
    const tardeParuro = new Date('2026-09-21T14:31:00Z')
    const limiteLampa = new Date('2026-09-21T14:15:00Z')
    const tardeLampa = new Date('2026-09-21T14:16:00Z')

    expect(indiceDeSemanaEnLima(limiteParuro)).toBe(lunes)
    expect(horaParuro).toBe(9 * 60)
    expect(horaLampa).toBe(9 * 60)
    expect(textoDeCorte('paruro', '09:00')).toBe('09:30')
    expect(textoDeCorte('lampa', '09:00')).toBe('09:15')
    expect(estadoPorHoraDeEntrada(limiteParuro, horaParuro, 'paruro')).toBe(
      'presente',
    )
    expect(estadoPorHoraDeEntrada(tardeParuro, horaParuro, 'paruro')).toBe(
      'tardanza',
    )
    expect(estadoPorHoraDeEntrada(limiteLampa, horaLampa, 'lampa')).toBe(
      'presente',
    )
    expect(estadoPorHoraDeEntrada(tardeLampa, horaLampa, 'lampa')).toBe(
      'tardanza',
    )
    expect(estadoPorHoraDeEntrada(limiteParuro, horaLampa, 'lampa')).toBe(
      'tardanza',
    )
  })

  it('aprobar a las 10:20 deja presente en Paruro y tardanza en Lampa, y un pendiente sin sucursal cuenta como Lampa', () => {
    const instante = instanteDesdeFechaHoraLima('2026-09-26', '10:20')
    expect(instante).not.toBeNull()
    if (instante === null) return

    expect(
      estadoAlAprobar({
        instante,
        sucursalDocumento: 'paruro',
        horaEntradaMinutos: 10 * 60,
      }),
    ).toEqual({ sucursal: 'paruro', estado: 'presente' })
    expect(
      estadoAlAprobar({
        instante,
        sucursalDocumento: 'lampa',
        horaEntradaMinutos: 10 * 60,
      }),
    ).toEqual({ sucursal: 'lampa', estado: 'tardanza' })
    expect(
      estadoAlAprobar({
        instante,
        sucursalDocumento: undefined,
        horaEntradaMinutos: 10 * 60,
      }),
    ).toEqual({ sucursal: 'lampa', estado: 'tardanza' })
    expect(sucursalDeFichaje(undefined)).toBe('lampa')
  })

  it('el filtro de local trata un registro sin sucursal como Lampa', () => {
    const lista = [
      { id: 'paruro', sucursal: 'paruro' as const },
      { id: 'lampa', sucursal: 'lampa' as const },
      { id: 'viejo' },
    ]

    expect(
      filtrarFichajesPorSucursal(lista, 'lampa').map((cada) => cada.id),
    ).toEqual(['lampa', 'viejo'])
    expect(
      filtrarFichajesPorSucursal(lista, 'paruro').map((cada) => cada.id),
    ).toEqual(['paruro'])
    expect(filtrarFichajesPorSucursal(lista, 'todas')).toHaveLength(3)
  })
})

describe('conversión de tardanzas', () => {
  it('tres tardanzas de Paruro, a las 10:31, se vuelven una falta', () => {
    const marcas: Record<number, 'tardanza'> = {}
    for (const dia of [1, 2, 3]) {
      const instante = instanteDesdeFechaHoraLima(`2026-09-0${dia}`, '10:31')
      expect(instante).not.toBeNull()
      expect(
        estadoPorHoraDeEntrada(instante ?? new Date(0), 10 * 60, 'paruro'),
      ).toBe('tardanza')
      marcas[dia] = 'tardanza'
    }

    const totales = totalesDeCeldas(
      armarMes({
        anio: 2026,
        mes: 9,
        hoy: '2026-09-03',
        marcas,
      }),
    )
    expect(totales.tardanzasEnBruto).toBe(3)
    expect(convertirTardanzas(totales.tardanzasEnBruto, 0)).toEqual({
      tardanzas: 0,
      faltas: 1,
    })
    expect(totales.tardanzas).toBe(0)
    expect(totales.faltas).toBe(1)
  })

  it('cada 3 tardanzas se vuelven 1 falta y el resto sigue como tardanza', () => {
    expect(convertirTardanzas(0, 1)).toEqual({ tardanzas: 0, faltas: 1 })
    expect(convertirTardanzas(2, 0)).toEqual({ tardanzas: 2, faltas: 0 })
    expect(convertirTardanzas(3, 0)).toEqual({ tardanzas: 0, faltas: 1 })
    expect(convertirTardanzas(4, 1)).toEqual({ tardanzas: 1, faltas: 2 })
    expect(convertirTardanzas(6, 0)).toEqual({ tardanzas: 0, faltas: 2 })
  })
})

describe('nombre de la solicitud', () => {
  it('acepta un solo nombre y también nombre y apellido', () => {
    expect(nombreParaMostrar('Luis')).toBe('Luis')
    expect(nombreParaMostrar('Ana')).toBe('Ana')
    expect(nombreParaMostrar('  maría   lópez ')).toBe('maría lópez')
  })

  it('rechaza vacío, solo espacios, menos de 3 caracteres y dígitos', () => {
    expect(nombreParaMostrar('')).toBeNull()
    expect(nombreParaMostrar('   ')).toBeNull()
    expect(nombreParaMostrar('Al')).toBeNull()
    expect(nombreParaMostrar('Juan 2 Pérez')).toBeNull()
  })
})

describe('calendario del mes', () => {
  it('el sábado pasado sin marca es falta y el domingo queda en gris', () => {
    const celdas = armarMes({
      anio: 2026,
      mes: 9,
      hoy: '2026-09-27',
      marcas: { 24: 'presente' },
    })
    const porDia = new Map(celdas.map((celda) => [celda.dia, celda.clase]))

    expect(porDia.get(24)).toBe('presente')
    expect(porDia.get(26)).toBe('falta')
    expect(porDia.get(27)).toBe('domingo')
    expect(porDia.get(28)).toBe('proximo')
    expect(porDia.get(6)).toBe('domingo')
  })

  it('hoy sábado sin marca todavía no es falta', () => {
    const celdas = armarMes({
      anio: 2026,
      mes: 9,
      hoy: '2026-09-26',
      marcas: { 25: 'tardanza' },
    })
    const porDia = new Map(celdas.map((celda) => [celda.dia, celda.clase]))
    expect(porDia.get(26)).toBe('proximo')
    expect(porDia.get(25)).toBe('tardanza')
  })

  it('tres tardanzas del mes bajan el porcentaje como una falta', () => {
    const celdas = armarMes({
      anio: 2026,
      mes: 9,
      hoy: '2026-09-03',
      marcas: { 1: 'tardanza', 2: 'tardanza', 3: 'tardanza' },
    })
    const totales = totalesDeCeldas(celdas)
    expect(totales.tardanzas).toBe(0)
    expect(totales.faltas).toBe(1)
    expect(totales.porcentaje).toBe(0)
  })
})

describe('fecha y hora elegidas en Lima', () => {
  it('las 10:20 del 26 de septiembre siguen siendo ese día y cuentan como tardanza', () => {
    const instante = instanteDesdeFechaHoraLima('2026-09-26', '10:20')
    expect(instante).not.toBeNull()
    expect(estadoPorHoraDeEntrada(instante ?? new Date(0))).toBe('tardanza')
  })
})
