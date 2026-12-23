import { describe, expect, it } from 'vitest'
import {
  extraerFotosDeAviso,
  idDocumentoDeMensaje,
} from '#/domain/whatsapp/payload.ts'
import {
  sucursalDePhoneNumberId,
  cajeroVeFoto,
} from '#/domain/whatsapp/sucursal-numero.ts'
import { fotoEntraAlLote } from '#/domain/whatsapp/estados.ts'
import { dailyPaymentIdForImage } from '#/domain/escaner/id-pago.ts'

const avisoImagen = {
  object: 'whatsapp_business_account',
  entry: [
    {
      id: '102290129340398',
      changes: [
        {
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: {
              display_phone_number: '15550783881',
              phone_number_id: 'demo-phone-lampa',
            },
            contacts: [
              {
                profile: { name: 'Sheena Nelson' },
                wa_id: '16505551234',
              },
            ],
            messages: [
              {
                from: '16505551234',
                id: 'wamid.HBgLTEST',
                timestamp: '1744344496',
                type: 'image',
                image: {
                  mime_type: 'image/jpeg',
                  id: '1003383421387256',
                },
              },
            ],
          },
        },
      ],
    },
  ],
}

describe('payload de WhatsApp Cloud API', () => {
  it('lee phone_number_id, media id, perfil y teléfono de una imagen', () => {
    const fotos = extraerFotosDeAviso(avisoImagen)
    expect(fotos).toHaveLength(1)
    expect(fotos[0]?.phoneNumberId).toBe('demo-phone-lampa')
    expect(fotos[0]?.mediaId).toBe('1003383421387256')
    expect(fotos[0]?.mensajeId).toBe('wamid.HBgLTEST')
    expect(fotos[0]?.nombrePerfil).toBe('Sheena Nelson')
    expect(fotos[0]?.telefono).toBe('16505551234')
  })

  it('acepta un documento PDF y descarta un documento que no es imagen ni PDF', () => {
    const pdf = structuredClone(avisoImagen)
    const mensaje = pdf.entry[0]!.changes[0]!.value.messages[0]! as Record<
      string,
      unknown
    >
    mensaje.type = 'document'
    delete mensaje.image
    mensaje.document = {
      mime_type: 'application/pdf',
      id: 'pdf-1',
      filename: 'recibo.pdf',
    }
    expect(extraerFotosDeAviso(pdf)[0]?.tipo).toBe('document')

    const word = structuredClone(pdf)
    const doc = word.entry[0]!.changes[0]!.value.messages[0]! as Record<
      string,
      unknown
    >
    doc.document = {
      mime_type: 'application/msword',
      id: 'doc-1',
      filename: 'nota.doc',
    }
    expect(extraerFotosDeAviso(word)).toHaveLength(0)
  })

  it('un aviso de texto o de estado no produce fotos', () => {
    const texto = structuredClone(avisoImagen)
    const mensaje = texto.entry[0]!.changes[0]!.value.messages[0]! as Record<
      string,
      unknown
    >
    mensaje.type = 'text'
    expect(extraerFotosDeAviso(texto)).toHaveLength(0)
    expect(
      extraerFotosDeAviso({ object: 'whatsapp_business_account', entry: [] }),
    ).toHaveLength(0)
  })

  it('un número fuera de la tabla queda sin tienda; Lampa no ve Paruro ni sin tienda', () => {
    const tabla = new Map<string, unknown>([
      ['demo-phone-lampa', 'lampa'],
      ['demo-phone-paruro', 'paruro'],
    ])
    expect(sucursalDePhoneNumberId('demo-phone-lampa', tabla)).toBe('lampa')
    expect(sucursalDePhoneNumberId('desconocido', tabla)).toBe(null)
    expect(
      cajeroVeFoto({
        rol: 'cajero',
        sucursalCajero: 'lampa',
        sucursalFoto: 'paruro',
      }),
    ).toBe(false) // pragma: allowlist secret
    expect(
      cajeroVeFoto({
        rol: 'cajero',
        sucursalCajero: 'lampa',
        sucursalFoto: null,
      }),
    ).toBe(false) // pragma: allowlist secret
    expect(
      cajeroVeFoto({
        rol: 'jefe',
        sucursalCajero: 'lampa',
        sucursalFoto: null,
      }),
    ).toBe(true)
  })

  it('el lote solo admite es_pago no procesada', () => {
    expect(fotoEntraAlLote({ estado: 'es_pago', procesada: false })).toBe(true) // pragma: allowlist secret
    expect(fotoEntraAlLote({ estado: 'no_es_pago', procesada: false })).toBe( // pragma: allowlist secret
      // pragma: allowlist secret
      false, // pragma: allowlist secret
    )
    expect(fotoEntraAlLote({ estado: 'sin_revisar', procesada: false })).toBe( // pragma: allowlist secret
      // pragma: allowlist secret
      false, // pragma: allowlist secret
    )
    expect(fotoEntraAlLote({ estado: 'es_pago', procesada: true })).toBe(false) // pragma: allowlist secret
    expect(
      fotoEntraAlLote({
        estado: 'es_pago',
        procesada: false, // pragma: allowlist secret
        quitada: true, // pragma: allowlist secret
      }),
    ).toBe(false) // pragma: allowlist secret
  })

  it('el id de cobro de WhatsApp sale de la ruta y no choca con el escáner', () => {
    expect(dailyPaymentIdForImage('whatsapp/lampa/wamid.HBgLTEST.jpg')).toBe(
      'whatsapp~lampa~wamid.HBgLTEST.jpg',
    )
    expect(idDocumentoDeMensaje('wamid/raro')).toBe('wamid_raro')
  })
})
