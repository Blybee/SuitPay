import { describe, expect, it } from 'vitest'
import { atajoDeHerramientas } from '../../../src/features/pedido/atajos.ts'

function tecla(
  campos: Partial<{
    altKey: boolean
    shiftKey: boolean
    ctrlKey: boolean
    metaKey: boolean
    code: string
    target: EventTarget | null
  }>,
) {
  return {
    altKey: false,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    code: 'KeyD',
    target: null,
    ...campos,
  }
}

describe('atajos de herramientas', () => {
  it('Mayús+Alt+D divide y Mayús+Alt+C captura', () => {
    expect(
      atajoDeHerramientas(
        tecla({ altKey: true, shiftKey: true, code: 'KeyD' }),
      ),
    ).toBe('dividir')
    expect(
      atajoDeHerramientas(
        tecla({ altKey: true, shiftKey: true, code: 'KeyC' }),
      ),
    ).toBe('captura')
  })

  it('Alt solo, Ctrl+Mayús y otras teclas no disparan', () => {
    expect(
      atajoDeHerramientas(tecla({ altKey: true, code: 'KeyD' })),
    ).toBeNull()
    expect(
      atajoDeHerramientas(
        tecla({ altKey: true, shiftKey: true, ctrlKey: true, code: 'KeyC' }),
      ),
    ).toBeNull()
    expect(
      atajoDeHerramientas(
        tecla({ altKey: true, shiftKey: true, code: 'KeyX' }),
      ),
    ).toBeNull()
  })

  it('no dispara si el foco está en un campo de texto', () => {
    const entrada = document.createElement('input')
    const area = document.createElement('textarea')
    expect(
      atajoDeHerramientas(
        tecla({ altKey: true, shiftKey: true, code: 'KeyD', target: entrada }),
      ),
    ).toBeNull()
    expect(
      atajoDeHerramientas(
        tecla({ altKey: true, shiftKey: true, code: 'KeyC', target: area }),
      ),
    ).toBeNull()
  })
})
