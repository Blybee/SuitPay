import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config.ts'

/**
 * Kit de capturas de los ajustes de UI de SIRE.
 * No entra en `tests/e2e`.
 *
 * npx playwright test --config playwright.capturas-ajustes.config.ts --workers=1
 */
export default defineConfig({
  ...base,
  testDir: './scripts',
  testMatch: 'capturar-sire-ajustes.spec.ts',
  projects: [
    {
      name: 'escritorio',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 720 },
      },
    },
  ],
})
