/**
 * ProjectId de los CLI de administración.
 *
 * No hay proyecto por omisión: un respaldo fijo apuntaría al Firebase de
 * producción actual si alguien olvida la variable. El orden es el mismo que
 * `src/server/firebase/project-id.ts`.
 */

function textoNoVacio(valor) {
  if (typeof valor !== 'string') return undefined
  const limpio = valor.trim()
  return limpio === '' ? undefined : limpio
}

export function projectIdDesdeEntorno(entorno = process.env) {
  return (
    textoNoVacio(entorno.GOOGLE_CLOUD_PROJECT) ??
    textoNoVacio(entorno.GCLOUD_PROJECT) ??
    textoNoVacio(entorno.VITE_FIREBASE_PROJECT_ID)
  )
}

export function exigirProjectId(entorno = process.env) {
  const projectId = projectIdDesdeEntorno(entorno)
  if (projectId === undefined) {
    console.error(
      'Falta GOOGLE_CLOUD_PROJECT (o GCLOUD_PROJECT / VITE_FIREBASE_PROJECT_ID). ' +
        'No hay proyecto Firebase por omisión.',
    )
    process.exit(1)
  }
  return projectId
}
