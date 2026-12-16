# SIRE

SuitPay importa la propuesta de ventas (RVIE) y la de compras (RCE), las cruza con lo emitido aquí y avisa las diferencias. No declara ni sube el registro.

## Fuentes

- Manual API SIRE Ventas v32 (alcance Desktop desde el 30/09/2026): servicio 5.1 token, 5.18 propuesta, 5.16 ticket, 5.17 descarga.
- Prueba en vivo del 12/12/2026: el token responde `expires_in: 3600`. SuitPay lo reusa en el proceso hasta un minuto antes. Un 401 de api-sire con ese token recién emitido es alcance Web, no una clave inválida. «Probar conexión» llama a `.../rvierce/padron/web/omisos/140000/periodos` y no devuelve el cuerpo.
- Manual API SIRE Compras v29: misma autenticación; la descarga de archivo es el servicio 5.32, misma URL.
- Índice vigente al 12/10/2026: https://cpe.sunat.gob.pe/node/148
- TXT de ventas: Anexo 3 de la RS 000112-2021/SUNAT, con los campos reescritos por el Anexo III de la RS 000138-2023/SUNAT.
- TXT de compras leído para el cruce: Anexo 11 de la RS 000040-2022/SUNAT.

Al generar las credenciales en SOL, la URI es «MIGE RCE y RVIE - SIRE» y el alcance es Desktop. El navegador no llama a SUNAT.

## Decisiones que usa el código

- El export de ventas tiene 33 campos. Los 34–40 los completa SUNAT. Los 41–57 no se usan: el anexo pide omitir también los palotes.
- La nota 5 del Anexo III de 2023 limita la excepción de identidad de la boleta menor a S/ 700 a los comprobantes físicos. Las boletas electrónicas llevan el documento aunque el total sea menor.
- «CLIENTE VARIOS» no se escribe en el campo 13. El tipo de la tabla 1 para sin documento es 0, distinto del código que usa el emisor electrónico.
- El desglose (base, IGV, exonerado, inafecto, ICBPER, total) sale del XML del emisor, en céntimos. No se divide el total entre 1.18.
- Los anulados se exportan con importes en 0.00 (nota 3 de 2023: baja comunicada). Un rechazado no se trata como anulado.
- El secreto `SUITPAY_SOL_SIRE` no lo crea SuitPay y no va en `apphosting.yaml`: el servidor lo lee por la API de Secret Manager. Antes de la primera Clave SOL real hay que confirmar la región (Ley 29733) y los Data Access audit logs, y el secreto tiene que existir. La cuenta del backend necesita, sobre ese secreto, `roles/secretmanager.viewer` (consultar y listar versiones), `roles/secretmanager.secretAccessor` (leer el valor) y `roles/secretmanager.secretVersionAdder` (agregar una versión). Los dos últimos solos no alcanzan: sin `secrets.get` el guardado responde como si SUNAT no hubiera contestado. La auditoría de cambios no guarda el valor y no se borra desde la app: la conservación mínima que cita el DS 016-2024-JUS es de dos años. Esa lista no se muestra en la pantalla de credenciales; solo aparece el error si el secreto todavía no está provisionado.
- Notas de crédito, CAR, liquidación de IGV, renta, compras con orden y planilla quedan fuera de este módulo.
