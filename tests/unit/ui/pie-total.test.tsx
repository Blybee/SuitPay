import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PieTotal } from '../../../src/ui/componentes/PieTotal.tsx'

const propsBase = {
  total: 1_250,
  medioPago: 'efectivo',
  onCambiarMedioPago: () => undefined,
  estado: 'listo' as const,
  motivoDeBloqueo: null,
  onEmitir: () => undefined,
  onDividir: () => undefined,
}

describe('PieTotal', () => {
  it('Captura del menú de herramientas dispara onCapturarLista', async () => {
    const usuario = userEvent.setup()
    const onCapturarLista = vi.fn()
    render(
      <PieTotal
        {...propsBase}
        onCapturarLista={onCapturarLista}
        puedeCapturarLista
      />,
    )

    expect(
      screen.queryByRole('button', { name: 'Capturar lista de productos' }),
    ).toBeNull()
    await usuario.click(screen.getByRole('button', { name: 'Herramientas' }))
    await usuario.click(screen.getByRole('menuitem', { name: /Captura/ }))
    expect(onCapturarLista).toHaveBeenCalledTimes(1)
  })

  it('sin productos la captura queda deshabilitada y no dispara', async () => {
    const usuario = userEvent.setup()
    const onCapturarLista = vi.fn()
    render(
      <PieTotal
        {...propsBase}
        onCapturarLista={onCapturarLista}
        puedeCapturarLista={false}
      />,
    )

    await usuario.click(screen.getByRole('button', { name: 'Herramientas' }))
    const captura = screen.getByRole('menuitem', { name: /Captura/ })
    expect(captura).toBeDisabled()
    await usuario.click(captura)
    expect(onCapturarLista).not.toHaveBeenCalled()
  })

  it('Escape devuelve el foco al disparador y Enter en Dividir lo llama', async () => {
    const usuario = userEvent.setup()
    const onDividir = vi.fn()
    render(
      <PieTotal
        {...propsBase}
        onCapturarLista={() => undefined}
        puedeCapturarLista
        onDividir={onDividir}
      />,
    )

    const disparador = screen.getByRole('button', { name: 'Herramientas' })
    expect(disparador).toHaveAttribute('aria-haspopup', 'menu')
    await usuario.click(disparador)
    expect(disparador).toHaveAttribute('aria-expanded', 'true')
    await usuario.keyboard('{ArrowDown}')
    expect(
      screen.getByRole('menuitem', { name: /Dividir pedido/ }),
    ).toHaveFocus()
    await usuario.keyboard('{Enter}')
    expect(onDividir).toHaveBeenCalledTimes(1)

    await usuario.click(disparador)
    await usuario.keyboard('{Escape}')
    expect(disparador).toHaveFocus()
    expect(disparador).toHaveAttribute('aria-expanded', 'false')
  })
})
