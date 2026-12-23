# Fotos de WhatsApp (Cloud API)

Recepción de capturas y cotizaciones que los clientes envían a los números
de Lampa y de Paruro. El tablero está en `/scanner/whatsapp`.

## Contrato (documentación oficial)

- Verificación GET `hub.mode`, `hub.verify_token`, `hub.challenge` y firma
  `X-Hub-Signature-256`:
  https://developers.facebook.com/docs/graph-api/webhooks/getting-started
- Guía de webhooks de WhatsApp:
  https://developers.facebook.com/docs/whatsapp/cloud-api/guides/set-up-webhooks
- Payload de mensajes (`metadata.phone_number_id`, `contacts`, `messages`):
  https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/components
- Imagen (`type: image`, `image.id`):
  https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/image
- Documento (`type: document`; se aceptan imagen y PDF):
  https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/document
- Descarga: GET del media id y GET de la URL con el token:
  https://developers.facebook.com/docs/whatsapp/cloud-api/reference/media

Endpoint: `GET/POST /api/whatsapp/webhook`.

## Secretos (aún no existen)

| Variable                 | Uso                       |
| ------------------------ | ------------------------- |
| `WHATSAPP_VERIFY_TOKEN`  | Verificación GET          |
| `WHATSAPP_APP_SECRET`    | Firma del POST            |
| `WHATSAPP_ACCESS_TOKEN`  | Descarga de medios        |
| `WHATSAPP_GRAPH_VERSION` | Opcional, omisión `v22.0` |

Sin los tres primeros el webhook responde apagado (GET y POST en 503) y no
procesa. Un 200 haría que Meta diera el aviso por entregado. No van en
`.cursor/environment.json`.

## Números y sucursal

Colección `whatsapp_numeros/{phone_number_id}` con `sucursal`: `lampa` o
`paruro`. Vacía en producción hasta tener los IDs reales. El emulador siembra
`demo-phone-lampa` y `demo-phone-paruro` (ficticios). Un número ausente deja
la foto con `sucursal: null`; solo jefe y administrador la ven.

## Almacenamiento

El escáner guarda en Firebase Storage. Aquí igual: `whatsapp/{sucursal|sin-tienda}/…`
con Admin SDK. El proyecto de la empresa está en Spark, donde Storage pide
Blaze. Si el bucket falla, los bytes van a `whatsapp_medios` en Firestore
(trozos de 700 KiB).

## Cargador interno

`cargarFotoInternaWhatsAppFn` usa el mismo `recibirFotoWhatsApp` que el
webhook. Solo administrador o jefe, y solo con emulador o `NODE_ENV` distinto
de production. En producción no se muestra.

## Quitar del tablero

Cajero y administrador pueden quitar una foto que no está procesada. El
servidor marca `quitada: true` y no borra el documento ni el medio. La foto
deja de listarse y no entra al lote. Un segundo quite de la misma foto no
falla. El jefe no puede quitar. El cajero solo quita fotos de su sucursal.

## Lote

Solo fotos `es_pago` no procesadas y no quitadas. El servidor relee sucursal y estado.
Reutiliza Gemini (`analizarImagenDePago`) o Vision. El cobro queda en
`daily_payments` con `source: whatsapp`. La hora del cobro es la leída de la
foto; si no se lee, la de recepción en Lima. Un segundo proceso no suma otro
cobro (`dailyPaymentIdForImage`).
