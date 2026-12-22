# Dividir pedido (dos workspaces)

Parte el pedido en curso entre el slot 1 y el slot 2 del mismo mostrador. No guarda cotización ni emite al partir.

## Sub-features

- Acción **Dividir pedido** dentro del menú **Herramientas** del pie (Mayús+Alt+D). La cámara del pie es el ítem **Captura** (Mayús+Alt+C).
- Cada línea se queda, se va o se parte por cantidad.
- Subtotales en vivo de ambos lados y una sola confirmación.
- El workspace activo conserva el tipo de documento. El otro abre como nota de venta, con los mismos precios.
- Guardar la cotización del slot activo no cierra el otro workspace.

## Cómo llegar

1. `/acceso` como vendedor (`entrarComoVendedorE2E`).
2. Tab **Pedido**, con al menos dos líneas.

## Driving con Playwright

Spec: `tests/e2e/dividir-pedido.spec.ts`.

```bash
node .cursor/skills/verify-suitpay/scripts/doctor.mjs
bash .cursor/skills/verify-suitpay/scripts/drive-feature.sh dividir-pedido
```

Selectores:

- `getByTestId('herramientas-pedido')` y el ítem `Dividir pedido`
- atajo `Shift+Alt+KeyD` con el foco fuera de un campo de texto
- grupo `Reparto de {descripción}`
- `getByLabel('Total que se queda')` y `Total que se va`
- `getByTestId('confirmar-division')`
- botón `cambiar de workspace`

## Gotchas

- Si el otro workspace ya tiene líneas, Dividir avisa con un toast y no cambia el pedido.
- Un pedido de vecino (`generacionPedido` o fechas de deuda) y una captura en revisión también bloquean.
- Emitir sigue usando `vaciar()` del almacén. Desde el slot 1 el otro workspace sigue en la misma sesión. Guardar cotización usa `reiniciarSlotActivo()` para que el otro slot sobreviva a una recarga.
