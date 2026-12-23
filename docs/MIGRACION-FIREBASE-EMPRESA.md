# Migración de SuitPay al Firebase de la empresa

Este documento inventaría lo que SuitPay usa de Firebase y deja los pasos para
levantarlo en el proyecto de Distribuidora Salomón. **No aplica cambios** en
ningún proyecto: no crea bases, no despliega reglas y no toca App Hosting.

Producción actual: App Hosting en `us-east4`, en el proyecto default de `.firebaserc`.
El proyecto de la empresa está en plan Spark, sin servicios activados y sin
cuenta de facturación. El ID de ese proyecto **no está en este repositorio** y
no se inventa aquí. En los comandos se escribe como `$env:PROYECTO_EMPRESA`.

`.firebaserc` y `apphosting.yaml` siguen apuntando a producción actual para no
cambiar un despliegue vivo. Cualquier comando contra la empresa lleva
`--project $env:PROYECTO_EMPRESA`. Un `firebase deploy` sin `--project` sigue
yendo al default de `.firebaserc`.

## Inventario (según el repo)

### Lo que el cliente ya lee por variables

`src/infra/firebase/cliente.ts` inicializa Firebase con:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_APP_ID`

El Admin SDK resuelve el projectId en `src/server/firebase/project-id.ts`:
`GOOGLE_CLOUD_PROJECT`, luego `GCLOUD_PROJECT`, luego `VITE_FIREBASE_PROJECT_ID`.
`GOOGLE_CLOUD_PROJECT` tiene que coincidir con `VITE_FIREBASE_PROJECT_ID`.

Los CLI de administración (`bootstrap-admin`, `crear-jefe`, `caducar-trazas`,
`publicar-catalogo`, `sembrar-parametros`) exigen esas variables. Ya no hay
projectId de producción por omisión.

### Firestore

- Edición: **Standard**, base `(default)`. El código usa `getFirestore(app)` sin
  id de base nombrada.
- Región: **el repo no la declara**. La ubicación se elige al crear la base y
  **no se puede cambiar después**. Antes de crearla hay que leer la región de
  la base actual en el proyecto de producción actual (Firebase Console → Firestore →
  Data) y decidir si la empresa replica esa región o elige otra. No asumas
  `us-east4`: esa es la región de App Hosting, no necesariamente la de
  Firestore.
- Reglas: `firestore.rules` (el backend escribe con Admin SDK; el cliente no
  escribe comprobantes).
- Índices compuestos: `firestore.indexes.json` (8 índices).
- Colecciones que nombra el Admin SDK: `catalogo`, `clientes`, `indices`,
  `comprobantes`, `resumenes_ventas`, `series`, `cotizaciones`, `capturas`,
  `usuarios`, `config`, `transportistas`, `inventario`, `aprendizaje`,
  `lotesAprendizaje`, `revisionesAprendizaje`, `sesionesEntrenamiento`,
  `fichajes`, `fichajeReservas`, `tiposDeCambio`, `ventas_historicas`,
  `resumenes_ventas_historicas`, `empresa`, `proveedores`, `sire_rvie`,
  `sire_rce`, `auditoria_sire`, más `listasRequerimiento/{uid}/diasLista/{dia}`
  y `cotizaciones/{id}/deudasPorDia/{dia}`.
- TTL (`caducaEn`): `diasLista`, `capturas`, `lotesAprendizaje`,
  `revisionesAprendizaje`, `sesionesEntrenamiento`. Ver
  `docs/CICLO-DE-VIDA-MEDIOS.md`. Los borrados TTL **no tienen cuota gratuita**:
  hace falta facturación (Blaze).

### Authentication

- Método que usa la app: **correo y contraseña**
  (`signInWithEmailAndPassword`). No hay Google, anónimo ni teléfono en el
  código de sesión.
- Roles en custom claims: `rol` (`vendedor` | `administrador` | `jefe`) y
  `activo`. Las reglas de Firestore leen esos claims.
- El alta de usuarios la hace el Admin SDK (`createUser` +
  `setCustomUserClaims`), no un registro público.
- `firebase.json` declara `auth.providers.emailPassword: true` para poder
  desplegar ese método con `firebase deploy --only auth`.
- App Check: fuera de alcance.

### Cloud Storage

- El dictado, la foto y el PDF de captura suben a `capturas/{uid}/{id}.{ext}`.
- Reglas: `storage.rules`. Lifecycle: `storage.lifecycle.json` (audio 1 día,
  foto 7 días). El PDF no tiene regla de lifecycle en ese archivo.
- Desde 2024/2026 Cloud Storage for Firebase **exige plan Blaze**, también el
  bucket por omisión. En Spark las llamadas responden 402/403.
- Los buckets nuevos se llaman `PROJECT_ID.firebasestorage.app`. El bucket de
  producción actual ya usa ese sufijo. El respaldo del Admin SDK
  (`PROJECT_ID.appspot.com`) solo aplica si no hay
  `VITE_FIREBASE_STORAGE_BUCKET`.

### App Hosting

- Es el servidor de SuitPay (TanStack Start + Nitro). **Exige Blaze.**
- Configuración: `apphosting.yaml` (`minInstances: 0`, `maxInstances: 2`,
  `cpu: 1`, `memoryMiB: 1024`).
- Región actual de producción: `us-east4` (dato operativo; el yaml no fija
  región).
- Hosting clásico: `firebase.json` declara el site `suitpay` para estáticos.
  El producto corre en App Hosting, no en ese site.

### Cloud Functions

- **No hay** carpeta `functions` ni bloque `functions` en `firebase.json`.
- El backend son las funciones de servidor de TanStack Start dentro de App
  Hosting. Cloud Scheduler está fuera de diseño.
- El servidor MCP (`docs/MCP.md`) está previsto como Cloud Run
  (`suitpay-mcp`, `us-central1`). Tampoco es Cloud Functions, y Cloud Run
  exige Blaze. Este documento no lo despliega.

### Secret Manager (solo nombres)

En `apphosting.yaml`, availability `RUNTIME`:

| Variable de entorno | Nombre del secreto |
| --- | --- |
| `PROVEEDOR_TOKEN` | `suitpay-proveedor-token` |
| `ASISTENCIA_CLAVE_PRIMARIA` | `suitpay-asistencia-clave-primaria` |
| `ASISTENCIA_CLAVE_SECUNDARIA` | `suitpay-asistencia-clave-secundaria` |
| `OPENROUTER_API_KEY` | `OPENROUTER_API_KEY` |
| `WORKOS_API_KEY` | `suitpay-mcp-workos-api-key` |

Fuera de `apphosting.yaml`, leído por API (`src/server/sire/secretos.ts`):

| Nombre del secreto |
| --- |
| `SUITPAY_SOL_SIRE` |

Secret Manager es un producto de Google Cloud: **espera a Blaze**. Este
inventario confirma nombres, no valores.

## Requerimientos antes de tocar la consola

### Bloqueantes

- ID real del proyecto Firebase de la empresa (`PROYECTO_EMPRESA`).
- Acceso de Owner/Editor a esa consola (esta VM no lo tiene).
- Región de Firestore de la empresa, decidida **antes** de crear la base.
  Hace falta leer la región actual del proyecto de producción actual; el repo no la
  guarda.
- Cuenta CLI autenticada contra el proyecto de la empresa, no contra el proyecto de producción actual.

### Deseables

- Correo y nombre del primer administrador (para `bootstrap-admin.mjs`, cuando
  Auth ya exista).
- App web registrada en el proyecto de la empresa (apiKey, appId, authDomain,
  storageBucket). Hace falta para App Hosting; no hace falta para crear
  Firestore, reglas, índices y Auth.
- Región de App Hosting de la empresa (hoy producción usa `us-east4`).

## Fase Spark (ahora)

Solo Firestore (base, reglas, índices) y Authentication. Storage, TTL, App
Hosting, Secret Manager y Cloud Run esperan a Blaze.

En PowerShell, desde la raíz del repo, con la CLI de Firebase autenticada en
una cuenta que vea el proyecto de la empresa:

```powershell
$env:PROYECTO_EMPRESA = "<pegar-aqui-el-id-real>"
$env:REGION_FIRESTORE = "<pegar-aqui-la-region-elegida>"

firebase login
firebase projects:list
firebase use $env:PROYECTO_EMPRESA
```

Comprueba que `firebase use` muestra el proyecto de la empresa y **no** el de producción actual.

### 1. Crear Firestore Standard `(default)`

La región no se puede corregir después. Standard es la edición del diseño
(`specs/001-mostrador-asistido/plan.md`).

```powershell
firebase firestore:databases:create "(default)" `
  --location $env:REGION_FIRESTORE `
  --project $env:PROYECTO_EMPRESA
```

Equivalente en consola: Firestore → Create database → Standard → Native mode →
la región elegida → base `(default)`.

Comprobar:

```powershell
firebase firestore:databases:list --project $env:PROYECTO_EMPRESA
```

Tiene que aparecer `(default)` en `$env:REGION_FIRESTORE`.

### 2. Publicar reglas e índices

`firebase.json` ya apunta a `firestore.rules` y `firestore.indexes.json`.

```powershell
firebase deploy --only firestore:rules,firestore:indexes `
  --project $env:PROYECTO_EMPRESA
```

No uses `firebase deploy` a secas: el default de `.firebaserc` sigue siendo
producción actual, y un deploy completo también publicaría Hosting.

Comprobar:

```powershell
firebase firestore:indexes --project $env:PROYECTO_EMPRESA
```

Los índices compuestos pueden tardar en pasar a `READY`. Hasta entonces las
consultas que los usan fallan.

### 3. Activar Authentication (correo y contraseña)

En consola: Authentication → Get started → Sign-in method → Email/Password →
Enable. Deja desactivados Google, anónimo y teléfono: SuitPay no los usa.

Por CLI, con el bloque `auth` ya presente en `firebase.json`:

```powershell
firebase deploy --only auth --project $env:PROYECTO_EMPRESA
```

Authorized domains: deja `localhost` y, cuando exista App Hosting, añade el
dominio del backend. No hace falta ahora.

### 4. Lo que Spark no cubre, aunque el mostrador lo use

No actives Storage, no crees secretos y no crees el backend de App Hosting
mientras el proyecto siga en Spark.

El primer administrador (`scripts/bootstrap-admin.mjs`) puede esperar a tener
Auth. El script exige `$env:GOOGLE_CLOUD_PROJECT` igual al projectId de la
empresa y ADC de una cuenta con permiso. Sin App Hosting todavía no hay
mostrador publicado.

## Fase Blaze (cuando exista la cuenta de facturación)

Orden recomendado, todavía sin ejecutar desde este cambio:

1. Vincular facturación y pasar el proyecto a Blaze. Configurar alertas de
   presupuesto.
2. Crear el bucket de Storage por omisión. Anotar el nombre real
   (`….firebasestorage.app`). Publicar reglas:
   `firebase deploy --only storage --project $env:PROYECTO_EMPRESA`.
   Aplicar lifecycle:
   `gcloud storage buckets update gs://BUCKET --lifecycle-file=storage.lifecycle.json`.
3. Activar TTL de Firestore (`docs/CICLO-DE-VIDA-MEDIOS.md`). En Spark los
   documentos con `caducaEn` no se borran solos.
4. Crear en Secret Manager **solo los nombres** de la tabla de inventario.
   Cargar valores fuera de git y fuera de este chat. `SUITPAY_SOL_SIRE` no lo
   crea SuitPay; ver `docs/SIRE.md`.
5. Registrar la app web y copiar la config pública a un `apphosting.yaml` del
   backend de la empresa (o a las variables del backend). No reutilizar los
   valores del proyecto de producción actual. `GOOGLE_CLOUD_PROJECT` y
   `VITE_FIREBASE_PROJECT_ID` tienen que ser el ID de la empresa.
6. Crear el backend de App Hosting. Región: confirmarla; producción actual
   está en `us-east4`. Conceder a la cuenta del backend acceso a los secretos
   (`firebase apphosting:secrets:grantaccess`).
7. Cloud Functions: no hay nada que desplegar. El MCP en Cloud Run es un
   paso aparte (`docs/MCP.md`).
8. Sembrar parámetros y el primer administrador contra
   `$env:GOOGLE_CLOUD_PROJECT=$env:PROYECTO_EMPRESA`. Recién entonces copiar
   datos desde producción, si el negocio lo pide. Esta preparación no copia
   datos.

## Qué no hace este cambio

- No inicia sesión en Firebase ni en Google Cloud.
- No crea el proyecto de la empresa ni inventa su ID.
- No cambia `apphosting.yaml` de producción.
- No cambia el default de `.firebaserc`.
- No despliega reglas, índices, Auth ni Hosting.
