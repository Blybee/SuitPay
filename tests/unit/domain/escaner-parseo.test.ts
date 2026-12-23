import { describe, expect, it } from 'vitest'
import { parsePaymentData } from '#/domain/escaner/parsear-pago.ts'
import { dailyPaymentIdForImage } from '#/domain/escaner/id-pago.ts'
import { documentoDesdeTextoOcr } from '#/domain/escaner/documento-ocr.ts'
import { buildYapeDailyPaymentData } from '#/domain/escaner/pago-yape.ts'
import { parseYapeNotification } from '#/domain/escaner/yape-parse.ts'
import { decideIngestMatch } from '#/domain/escaner/yape-match.ts'
import { normalizeIngestPayload } from '#/domain/escaner/yape-payload.ts'
import {
  puedeBorrarCobro,
  puedeUsarEscaner,
  sucursalDeConsultaDelMonitor,
} from '#/domain/escaner/roles.ts'

describe('parseo de comprobante del escáner', () => {
  it('lee monto, medio y código de un Yape; un texto sin monto no inventa un cobro', () => {
    const leido = parsePaymentData(
      'Yapeaste\nS/ 25.50\nCódigo de operación 12345678\nHora 14:32',
    )
    expect(leido.paymentMethod).toBe('yape')
    expect(leido.amount).toBe(25.5)
    expect(leido.transactionCode).toBe('12345678')

    const vacio = parsePaymentData('foto borrosa sin importe')
    expect(vacio.amount).toBe(0)
  })

  it('el id del cobro sale de la ruta de la imagen y rechaza otra carpeta', () => {
    expect(dailyPaymentIdForImage('scanner-salo/cajero-1/171000.jpg')).toBe(
      'scanner-salo~cajero-1~171000.jpg',
    )
    expect(() => dailyPaymentIdForImage('capturas/cajero-1/foto.jpg')).toThrow(
      /Ruta de imagen/,
    )
  })

  it('el documento OCR no lleva expiresAt: el cobro se conserva', () => {
    const doc = documentoDesdeTextoOcr({
      texto: 'Yapeaste\nS/ 10.00\nCódigo de operación 87654321',
      imageUrl: 'gs://demo/scanner-salo/u/1.jpg',
      userId: 'u',
      sucursal: 'lampa',
      ocrEngine: 'salo',
    })
    expect(doc).not.toBeNull()
    expect(doc?.amount).toBe(10)
    expect(doc).not.toHaveProperty('expiresAt')
    expect(JSON.stringify(doc)).not.toMatch(/expiresAt/)
  })

  it('un OCR sin monto no produce documento', () => {
    expect(
      documentoDesdeTextoOcr({
        texto: 'sin datos de pago',
        imageUrl: 'gs://demo/x.jpg',
        userId: 'u',
      }),
    ).toBeNull()
  })
})

describe('cobro Yape persistente', () => {
  it('el alta por notificación no escribe expiresAt ni caduca el cobro', () => {
    const data = buildYapeDailyPaymentData({
      amount: 18,
      sucursal: 'paruro',
      userId: 'cajero-1',
      payerName: 'Ana',
      securityCode: '321',
      notificationId: 'n1',
      postTimeMs: Date.parse('2026-12-23T15:00:00.000Z'),
      rawText: 'Ana te yapeó S/ 18',
      nowMs: Date.parse('2026-12-23T15:01:00.000Z'),
    })
    expect(data.amount).toBe(18)
    expect(data.source).toBe('yape_notif')
    expect(data).not.toHaveProperty('expiresAt')
    expect(data).not.toHaveProperty('expiresAtMs')
  })
})

describe('aviso Yape y matching', () => {
  it('un ingreso se reconoce; un Yapeaste de salida no se vincula', () => {
    const ingreso = parseYapeNotification({
      title: 'Yape',
      text: 'Luis te yapeó S/ 12.00',
      bigText: 'Código de seguridad 456',
    })
    expect(ingreso.direction).toBe('incoming')
    expect(ingreso.amount).toBe(12)
    expect(ingreso.securityCode).toBe('456')

    const salida = parseYapeNotification({
      title: 'Yape',
      text: 'Yapeaste S/ 12.00 a Luis',
    })
    expect(salida.direction).toBe('outgoing')
  })

  it('una sola espera y ningún otro aviso vincula; dos esperas abren duda', () => {
    expect(
      decideIngestMatch({
        openPendings: [{ id: 'p1', status: 'waiting' }],
        openNotifications: [],
      }),
    ).toEqual({ action: 'link', pendingId: 'p1' })

    expect(
      decideIngestMatch({
        openPendings: [
          { id: 'p1', status: 'waiting' },
          { id: 'p2', status: 'waiting' },
        ],
        openNotifications: [],
      }).action,
    ).toBe('duda')
  })

  it('el APK plano y el contrato anidado llegan al mismo aviso', () => {
    const plano = normalizeIngestPayload({
      type: 'yape_notification',
      deviceId: 'caja-yape-1',
      title: 'Yape',
      text: 'Ana te yapeó S/ 9.00',
      postTime: 1_700_000_000_000,
      notificationKey: 'k1',
    })
    const anidado = normalizeIngestPayload({
      type: 'notification',
      deviceId: 'caja-yape-1',
      notification: {
        key: 'k1',
        title: 'Yape',
        text: 'Ana te yapeó S/ 9.00',
        bigText: '',
        postTime: 1_700_000_000_000,
      },
    })
    expect(plano.type).toBe('notification')
    expect(anidado.type).toBe('notification')
    if (plano.type === 'notification' && anidado.type === 'notification') {
      expect(plano.notification.key).toBe('k1')
      expect(anidado.notification.text).toBe(plano.notification.text)
    }
  })
})

describe('roles del escáner', () => {
  it('el vendedor no entra; el jefe consulta y no borra cobros', () => {
    expect(puedeUsarEscaner('vendedor')).toBe(false) // pragma: allowlist secret
    expect(puedeUsarEscaner('cajero')).toBe(true)
    expect(puedeBorrarCobro('jefe')).toBe(false) // pragma: allowlist secret
    expect(puedeBorrarCobro('cajero')).toBe(true)
  })

  it('el cajero no consulta el monitor sin sucursal; admin sí ve ambas cajas', () => {
    expect(
      sucursalDeConsultaDelMonitor({ rol: 'cajero', sucursal: '' }),
    ).toEqual({ listo: false }) // pragma: allowlist secret
    expect(
      sucursalDeConsultaDelMonitor({ rol: 'cajero', sucursal: 'lampa' }),
    ).toEqual({ listo: true, sucursal: 'lampa' })
    expect(
      sucursalDeConsultaDelMonitor({ rol: 'administrador', sucursal: '' }),
    ).toEqual({ listo: true })
  })
})
