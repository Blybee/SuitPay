import { afterEach, describe, expect, it } from 'vitest'
import { firmarCuerpoHub } from '../../../src/domain/whatsapp/firma.ts'
import { responderWebhookWhatsApp } from '../../../src/server/whatsapp/webhook.ts'

const VERIFY = 'verify-de-prueba-no-real'
const SECRET = 'app-secret-de-prueba-no-real'
const TOKEN = 'access-de-prueba-no-real'

function ponerSecretos(): void {
  process.env.WHATSAPP_VERIFY_TOKEN = VERIFY
  process.env.WHATSAPP_APP_SECRET = SECRET
  process.env.WHATSAPP_ACCESS_TOKEN = TOKEN
}

function quitarSecretos(): void {
  delete process.env.WHATSAPP_VERIFY_TOKEN
  delete process.env.WHATSAPP_APP_SECRET
  delete process.env.WHATSAPP_ACCESS_TOKEN
}

afterEach(() => {
  quitarSecretos()
})

describe('webhook /api/whatsapp/webhook', () => {
  it('sin secretos la verificación queda apagada y el POST no procesa', async () => {
    quitarSecretos()
    const get = await responderWebhookWhatsApp(
      new Request(
        'http://local/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=x&hub.challenge=99',
      ),
    )
    expect(get.status).toBe(503)
    expect(await get.text()).toBe('apagado')

    const post = await responderWebhookWhatsApp(
      new Request('http://local/api/whatsapp/webhook', {
        method: 'POST',
        body: '{"object":"whatsapp_business_account"}',
      }),
    )
    expect(post.status).toBe(503)
    expect(post.status).not.toBe(200)
    expect(await post.json()).toEqual({ ok: true, apagado: true })
  })

  it('si el POST apagado volviera a 200, Meta daría el aviso por entregado', async () => {
    quitarSecretos()
    const post = await responderWebhookWhatsApp(
      new Request('http://local/api/whatsapp/webhook', {
        method: 'POST',
        body: '{"object":"whatsapp_business_account"}',
      }),
    )
    expect(post.status).toBe(503)
    expect(post.status).not.toBe(200)
  })

  it('la verificación GET devuelve hub.challenge solo si el token coincide', async () => {
    ponerSecretos()
    const ok = await responderWebhookWhatsApp(
      new Request(
        `http://local/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=1158201444`,
      ),
    )
    expect(ok.status).toBe(200)
    expect(await ok.text()).toBe('1158201444')

    const mal = await responderWebhookWhatsApp(
      new Request(
        'http://local/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=otro&hub.challenge=1158201444',
      ),
    )
    expect(mal.status).toBe(403)
  })

  it('un POST con firma inválida se rechaza y no llega a guardar', async () => {
    ponerSecretos()
    const cuerpo = '{"object":"whatsapp_business_account","entry":[]}'
    const mala = await responderWebhookWhatsApp(
      new Request('http://local/api/whatsapp/webhook', {
        method: 'POST',
        headers: {
          'X-Hub-Signature-256': firmarCuerpoHub(cuerpo, 'secreto-incorrecto'),
        },
        body: cuerpo,
      }),
    )
    expect(mala.status).toBe(401)
    expect(await mala.json()).toEqual({ ok: false, error: 'firma_invalida' }) // pragma: allowlist secret
  })
})
