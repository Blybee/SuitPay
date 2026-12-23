/**
 * Escribe config/parametros por defecto (umbral 700 soles).
 *
 *   $env:GOOGLE_CLOUD_PROJECT="<project-id>"
 *   npx tsx scripts/sembrar-parametros.ts
 */

import { guardarParametros } from '../src/server/parametros/gestionar.ts'
import { exigirProjectId } from './proyecto-firebase.mjs'

process.env['GOOGLE_CLOUD_PROJECT'] = exigirProjectId()

const parametros = await guardarParametros({
  umbralIdentificacionBoleta: 70_000,
  ventanaAnulacion: 'mismo_dia',
  formatoImpresionPorDefecto: 'a4',
  iaTexto: 'openrouter',
  iaImagen: 'gemini',
})

console.log(JSON.stringify(parametros, null, 2))
