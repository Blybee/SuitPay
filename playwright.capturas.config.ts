import { defineConfig } from '@playwright/test'
import base from './playwright.config.ts'

/**
 * El kit de capturas no entra en `tests/e2e`, así que `playwright test`
 * de CI no lo carga. Se corre con este config:
 * CAPTURAR_SIRE_UI=1 npx playwright test --config playwright.capturas.config.ts --project=escritorio --workers=1
 */
export default defineConfig({
  ...base,
  testDir: './scripts',
  testMatch: 'capturar-sire-ui.spec.ts',
})
