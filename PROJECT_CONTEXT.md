# QA LabFlow Dashboard — Contexto para IA

*Actualizado al 02-12-2026.*

Este documento existe para que otra sesión de IA (Claude, ChatGPT, lo que sea)
entienda de una este proyecto sin tener que redescubrir todo leyendo el
historial de git commit por commit. Pegalo entero como primer mensaje/contexto
en la sesión nueva. El código es siempre la fuente de verdad: si algo de acá
no coincide con el código, manda el código (y conviene corregir este archivo).

## Qué es este proyecto

QA LabFlow es una **SPA sin backend** (React 18 + Vite 5 + Tailwind CSS,
persistencia 100% en `localStorage` del navegador) que genera un checklist de
QA dinámico para testear instalaciones del sistema de control de acceso
**Smartki** (producto de **Scharfstein**). Un técnico de QA carga la topología
de una instalación (controladores, puertas, periféricos, módulos, reglas), la
app genera automáticamente qué pruebas hay que ejecutar, permite marcarlas
Pass/Fail/Blocked/N/A, agregar comentarios/evidencia, registrar el tiempo de
prueba y exportar un reporte (pantalla, PDF y JSON).

- **Repo GitHub**: https://github.com/benja2203/qa-labflow-dashboard (rama
  principal `master`). Desde agosto 2026 los cambios se trabajan en una rama y
  se integran con Pull Request (#2, #3, #4), no con push directo a `master`.
- **Sin backend es una decisión de diseño deliberada**, no una limitación
  temporal. Todo vive en `localStorage` de un único navegador. Esto importa
  para cualquier feature nueva: nada se sincroniza entre técnicos ni entre
  máquinas. Las únicas salidas hacia afuera son los archivos exportados
  (JSON/ZIP/PDF) y el respaldo opcional a Google Sheets (ver abajo).
- Usuario de este proyecto: QA en Scharfstein, testea instalaciones del
  producto Smartki, trabaja con Jira. Prefiere que se le den opiniones
  directas y se le pregunte solo lo que es una decisión de negocio real, no
  que se le pida confirmación de cosas obvias.
- **Proyecto hermano: `cooper-validador`** (https://github.com/benja2203/cooper-validador).
  Herramienta Python de línea de comandos que revisa, en solo lectura, que la
  configuración de un recinto en Cooper esté completa y coincida con la
  planilla Excel, **antes** de ir a probar el hardware con LabFlow. Ver la
  sección "Relación con cooper-validador" al final.

## Reglas y convenciones que hay que respetar sí o sí

1. **Palabra prohibida: "Modberry"**. Nunca usarla en texto visible, label,
   comentario de UI ni string. El controlador se llama simplemente
   "Controlador". Hay una constante ofuscada
   `['mod', 'berry'].join('')` en `App.jsx` solo para migración de datos
   legacy — no tocarla ni "limpiarla".
2. **IDs de prueba estables por contenido** (desde el commit `33d2aec`):
   `community-{communityId}-{baseId}-test-{hash}`, donde `hash` es un FNV-1a
   del **texto de la prueba** (`createTaskId` en `checklist.js`). Consecuencias:
   - Insertar, reordenar o agregar pruebas en cualquier lugar del catálogo ya
     **no** mueve los resultados guardados de las demás pruebas.
   - **Cambiar la redacción de una prueba la "resetea"** (su resultado viejo
     queda huérfano). Si se corrige un texto de una prueba ya usada en
     instalaciones reales, hay que asumir eso o agregar una migración.
   - Si dos pruebas de un mismo dispositivo tienen exactamente el mismo
     texto, se desambiguan con sufijo `-1`, `-2`.
   - Hubo una migración única del esquema viejo posicional
     (`test-{índice}`) al nuevo, controlada por la key
     `qa-labflow-taskid-migration-v1`. No eliminarla.
3. **`npm run build` antes de dar por terminado cualquier cambio.** No hay
   tests unitarios ni lint en CI. `playwright` está como devDependency y se
   usó para verificar flujos reales en el navegador (migraciones, multivalidación,
   round-trip de export/import). Si la sesión tiene navegador, verificar con
   Playwright es mejor que solo el build.
4. **Git**: `git add` de los archivos tocados explícitamente (nunca `-A` a
   ciegas); mensaje en español explicando el *por qué*; rama + PR. Nada de
   `git push --force`, `git reset --hard` ni nada destructivo sin
   confirmación explícita.
5. **Al agregar pruebas nuevas al catálogo, revisar su clasificación** en
   `testClassification.js` (Tipo de prueba / Impacto) y sumar un
   `CATEGORY_OVERRIDES` si cae mal. Ver "Tabla de fallas".

## Modelo de datos (resumen — ver `deviceCatalog.jsx`, `accessConfig.js` y `App.jsx`)

```
community = {
  id, name, technicianName, installerName,
  modules: string[],              // ['invitaciones', 'remoto', 'qrcarnet']
  rules: {
    antipassback: bool,      antipassbackDoorIds: string[],
    cancelInvitation: bool,  cancelInvitationDoorIds: string[],
    multivalidation: bool,   multivalidationDoorIds: string[],
  },
  nodes: [{                       // cada nodo = un controlador físico
    id, type: 'controller', label,
    doors: [{ id, name, zone, type }],   // type: peatonal|vehicular|torniquete|barrera|porton|perimetral
    peripherals: [{
      type: 'qr'|'stickertag'|'lpr'|'facial'|'guardDesk'|'guardPda'|'hardbutton'|'monitor',
      qty,
      instances: [{
        id, label, doorId, direction,       // direction: entrada|salida|bidireccional
        port, portNote, ip,
        relaySource,                        // 'controller' | 'device' (relé integrado)
        relays[],                           // 'R1'..'R8' | 'OTRO' (ej. Moxa)
        relayNote, actionSeconds,
        cameraEnabled, cameraIp,            // solo qr y stickertag (CAMERA_CAPABLE_TYPES)
        cardReaderEnabled,                  // solo guardDesk (lector externo de carnet)
        signalLightEnabled, signalLightRelay, signalLightSeconds,  // solo lpr (luz/señalizador)
      }],
    }],
  }],
}
```

**Catálogo de dispositivos** (`src/data/deviceCatalog.jsx`, `DEVICE_CATALOG`):
cada entrada tiene `id`, `name`, `role`
(`controller`|`peripheral`|`optionalModule`), `phase`, `icon`, `tests: []`.

- **Controlador**: `controller`.
- **Periféricos**: `qr`, `stickertag`, `lpr`, `facial` (trae su propio QR
  integrado), `guardDesk`, `guardPda`, `hardbutton`, `monitor` (solo
  visualización en tiempo real, sin puerta ni relé).
- **Módulos opcionales**: `invitaciones`, `remoto`, `qrcarnet` (este último
  con `tests: []`: solo habilita pruebas `[Carnet]` en QR/Facial; ver
  "Decisiones").

## Cómo se arma el checklist (`src/utils/checklist.js`)

`buildChecklistByPhases(community)` recorre la topología y, por cada
dispositivo, toma las pruebas base del catálogo y les **inyecta pruebas
dinámicas** según configuración:

- **Anti-Passback** y **Cancelar Invitación**: por puerta. Aplican a
  `qr`, `lpr`, `facial`, `guardDesk`, `guardPda` (`ACCESS_DEVICES`).
  StickerTag **no** recibe Anti-Passback aunque comparta puerta. Cancelar
  Invitación aplica a QR/Facial solo si el módulo Invitaciones o Carnet está
  activo; la salida siempre se permite.
- **Multivalidación**: se marca **explícitamente por puerta**
  (`rules.multivalidationDoorIds`). Compartir puerta **no** implica
  multivalidación (una puerta puede aceptar Facial O StickerTag O LPR como
  alternativas). Marcada la puerta, `computeDoorFactors` calcula solo si es
  doble o triple según lo conectado (LPR / Facial / QR / StickerTag; la
  Facial aporta además su QR integrado como factor). Cada factor agrega su
  propio pipeline de pruebas (`MULTIVALIDATION_FACTOR_TESTS`). Las pruebas no
  asumen un orden entre factores (se quitó "LPR se valida primero" y la de
  patente en lista negra).
- **Cámara IP** (QR/StickerTag), **Lector de carnet** (Desk), **Señalización
  de luz** (LPR): flags por instancia que agregan pruebas, no dispositivos.
- **`[Carnet]` / `[Invitaciones]`** en QR/Facial según módulos activos.
- Un módulo con `tests.length === 0` no genera tarjeta.

`stripIconsForSnapshot` / `hydrateSnapshotIcons` sirven para la foto
congelada de un proyecto cerrado.

## Archivos clave

| Archivo | Qué hace |
|---|---|
| `src/App.jsx` | Estado global (vía `useLocalStorageState`), migraciones de datos legacy (incluida la de IDs de prueba), import/export JSON, archivar, wiring de handlers. |
| `src/data/deviceCatalog.jsx` | Catálogo de dispositivos/módulos y sus pruebas base. |
| `src/constants/accessConfig.js` | Tipos de puerta, sentidos, relés R1–R8/Otro, puertos, `DEFAULT_INSTANCE_LINK`, `CAMERA_CAPABLE_TYPES`, `CARD_READER_CAPABLE_TYPES`, `SIGNAL_LIGHT_CAPABLE_TYPES`. |
| `src/constants/testStatus.js` | Estados de prueba (`pending/pass/fail/blocked/na`). |
| `src/constants/observationScopes.js` / `observationStatus.js` | Alcance y estado (Pendiente/En revisión/Resuelta) de Observaciones Generales. |
| `src/utils/checklist.js` | Armado del checklist + IDs por hash (ver arriba). |
| `src/utils/checklistFilters.js` | Filtros por Estado/Fase/Dispositivo + progreso por chip. |
| `src/utils/report.js` | Resumen, issues del reporte, ficha técnica (`getTechnicalDeviceReport`), `buildCommunityExportPayload`. |
| `src/utils/testClassification.js` | `TEST_CATEGORIES`, `classifyTest`, `getDeviceDependencies` ("También afecta"), `getFailureTableRows`. |
| `src/utils/testSessions.js` | Sesiones de prueba: duración, tiempo efectivo, formato. |
| `src/utils/generalReport.js` | Agregado entre comunidades para el Reporte General. |
| `src/utils/pdfReport.js` | PDFs con `jsPDF` (comunidad, general, ficha técnica, tabla de fallas en horizontal). |
| `src/utils/externalBackup.js` | Envío opcional de la excepción de entrega a un Google Apps Script. |
| `src/utils/storageUsage.js` | Uso de `localStorage` por categoría (cuota estimada 5 MB). |
| `src/components/Sidebar.jsx` | Comunidades, Nueva, Importar JSON, Exportar varias, Reporte General, Respaldo externo, indicador de almacenamiento. |
| `src/components/CommunityForm.jsx` | Formulario de topología, módulos y reglas por puerta. |
| `src/components/Dashboard.jsx` | Vista de una comunidad: estado, sesiones de prueba, filtros, Observaciones Generales, excepción, proyecto cerrado, fases. |
| `src/components/PhaseSection.jsx` / `DeviceCard.jsx` / `TaskRow.jsx` | Render del checklist; `DeviceCard` tiene la nota de dispositivo y "Marcar como…" en bloque. |
| `src/components/ApprovalPanel.jsx` | Semáforo APTO / NO APTO / BLOQUEADO / EN PROGRESO. |
| `src/components/DeliveryDecision.jsx` + `SignaturePad.jsx` | Entregado bajo excepción, con firma a mano. |
| `src/components/TestSessionsPanel.jsx` | Inicio/término de sesiones de prueba. |
| `src/components/ReportModal.jsx` / `TechnicalSheetModal.jsx` | Reporte final y ficha técnica en pantalla. |
| `src/components/GeneralReportView.jsx` | Reporte General ejecutivo. |
| `src/components/BulkExportModal.jsx` | Exportar varias comunidades en un `.zip`. |
| `src/components/BackupSettingsModal.jsx` | URL del respaldo externo. |
| `src/components/StorageUsageIndicator.jsx` | Barra de uso de `localStorage`. |

## LocalStorage keys en uso

`qa-labflow-communities`, `qa-labflow-selected-community`,
`qa-labflow-task-results`, `qa-labflow-general-observations`,
`qa-labflow-delivery-exceptions`, `qa-labflow-closed-projects`,
`qa-labflow-device-notes`, `qa-labflow-test-sessions`,
`qa-labflow-backup-webhook-url`, `qa-labflow-taskid-migration-v1` (bandera de
migración, no datos).

## Funcionalidades (estado actual)

1. **Filtros de checklist** por Estado/Fase/Dispositivo con progreso por chip.
2. **Tres capas de observaciones** (no mezclar, ver "Decisiones"):
   comentario por prueba → nota por dispositivo → Observaciones Generales
   (con alcance por tipo de dispositivo o "Proceso/Documentación", y estado
   Pendiente / En revisión / Resuelta). Fecha/hora de cada observación visible
   en pantalla y PDF.
3. **Nota de dispositivo** (`deviceNotes[deviceId] = {status, comment}`):
   marca todas las pruebas de un equipo en bloque y el motivo aparece **una
   sola vez** en el reporte ("aplica a N pruebas"). Una prueba editada aparte
   sale con su propio detalle.
4. **Aprobación automática** (`getFinalLabStatus`): APTO / NO APTO /
   BLOQUEADO / EN PROGRESO, siempre derivada de los resultados.
5. **Entregado bajo excepción**: decisión de negocio aparte, con quién
   autoriza, motivo y **firma digital** (canvas). Se muestra como badge junto
   al estado, no lo reemplaza. Opcionalmente se respalda en Google Sheets vía
   un Apps Script Web App configurable (`externalBackup.js`).
6. **Smartki Guard separado en Desk y PDA** (flujos y hardware distintos),
   con migración `type: 'guard'` → `'guardDesk'`. Desk/PDA y Monitor quedan
   fuera de la ficha técnica de puertas/relés (`DOOR_RELAY_EXEMPT_TYPES`).
7. **Reglas por puerta**: Anti-Passback, Cancelar Invitación, Multivalidación
   (ver "Cómo se arma el checklist").
8. **Cerrar proyecto**: guarda una **foto congelada** (checklist sin íconos +
   resultados + notas) en `qa-labflow-closed-projects`; el checklist deja de
   recalcularse desde el catálogo y todo queda en solo lectura. "Reabrir"
   descarta la foto (estado único, sin historial), con confirmación.
9. **Archivar proyecto cerrado**: descarga el JSON completo y lo saca de
   `localStorage` (con confirmación). Indicador de almacenamiento en el
   Sidebar que avisa al acercarse a ~5 MB.
10. **Importar / Exportar JSON** por comunidad (incluye foto de cierre,
    sesiones, excepción firmada; remapeo de IDs al reimportar) y **Exportar
    varias** en un único `.zip` (un JSON por proyecto, `fflate`). Cada JSON es
    importable por separado.
11. **Sesiones de prueba** (`qa-labflow-test-sessions`,
    `{ [communityId]: [{ id, startedAt, endedAt|null }] }`): una lista porque
    las pruebas se cortan y se retoman. El reporte muestra primer inicio,
    último término y tiempo efectivo (sin pausas), y avisa si es un reporte
    parcial. Cerrar el proyecto cierra la sesión abierta.
12. **Tabla "Detalle de pruebas con falla o bloqueo"** (pedido del
    arquitecto): bajo el Resumen ejecutivo, páginas horizontales en el PDF, una
    fila por prueba Fail/Blocked: Fase · Módulo/método · Equipo · Prueba ·
    Tipo de prueba · Estado · Impacto · También afecta. Grilla plana (la fase
    se repite) porque se lleva a Excel y Looker. Tipo e Impacto son
    categorías **fijas** calculadas desde el texto (palabras clave +
    `CATEGORY_OVERRIDES`), así funciona con proyectos cerrados e importados.
    "También afecta" se deriva de la topología.
13. **Reporte General** (todas las comunidades **de este navegador**):
    frase-resumen, observaciones de proceso/documentación vs fallas técnicas
    confirmadas, distribución de estados, incidencias por instalador, defectos
    por dispositivo, detalle por proyecto con el peor estado primero. PDF con
    paridad.
14. **Reporte por comunidad**: PDF compacto (recomendado) y completo; sin
    branding "QA LabFlow". Se quitó el recuadro "Instalación no lista para QA"
    del reporte por proyecto (duplicaba Observaciones Generales).

## Decisiones de diseño importantes (el *por qué*)

- **Tres capas de observaciones, no mezclar.** Si se pide "un comentario en
  bloque" o similar, preguntar en qué capa va antes de implementar.
- **El estado técnico nunca se modifica a mano.** Las decisiones de negocio
  van aparte (`deliveryException`).
- **"Cerrar proyecto" es un estado único, no un historial.** Cerrar/reabrir
  varias veces conservando versiones sería una feature nueva.
- **El Reporte General es local-only.** Un reporte con todos los técnicos
  requiere backend o un mecanismo de fusión de exports: decisión de
  arquitectura, no un cambio chico.
- **Multivalidación se marca por puerta**, nunca se infiere solo de que haya
  varios lectores en la misma puerta (eso generó falsos positivos).
- **Módulos "solo-flag"** (`tests: []`, caso `qrcarnet`) son válidos; el
  armado del checklist no genera tarjeta vacía para ellos.
- **Categorías de la tabla de fallas fijas**, no texto libre, para poder
  agrupar entre proyectos.

## Pendientes conocidos

- **Menos color decorativo en el reporte**: sacar los colores de sección (el
  morado de Observaciones Generales, el naranja de fondo de la excepción) y
  dejar color solo donde informa (badges de estado). Conversado, no hecho.
- **Integración con cooper-validador**: probar con un recinto real (Bodenor). Etapa 3 opcional (ver abajo).

## Relación con cooper-validador

Los dos proyectos son dos etapas del mismo proceso de certificación:

1. Servicio técnico avisa que la instalación está lista.
2. **cooper-validador** revisa desde el escritorio la configuración en Cooper
   (y contra la planilla Excel): equipos faltantes/sobrantes, relés, puertas,
   controladores, IP, Sync, online/offline, versiones, multivalidación. Si hay
   errores, se devuelve a servicio técnico con su informe HTML.
3. Sin errores, se va a laboratorio/terreno y se prueba el hardware con
   **LabFlow**.

Equivalencias útiles entre ambos modelos:

| Cooper / validador | LabFlow |
|---|---|
| `QR` (número en `local_ip`) | `qr` |
| `ANTENA` (ZK, sticker tag) | `stickertag` |
| `CAMARA` (LPR, con IP) | `lpr` |
| `ROSTRO` (panel facial, con IP) + su `QR FRxx` en la misma puerta | `facial` (una sola tarjeta con sus 13 pruebas atómicas Face + QR integrado; un `QR` numérico independiente queda separado como `qr`) |
| `PDA` (Smartki Guard / Desk; Cooper no los distingue) | `guardDesk` / `guardPda` |
| `APP` (Smartki, control remoto) | módulo `remoto` |
| Canal relé 480/481/482/483/472/473/474 | `R1`…`R7` (R8 sin confirmar en Cooper) |
| `...-controller-N` | nodo `controller` N |
| Registros con salidas encadenadas (panel + QR + relé) | puerta en `multivalidationDoorIds` |

### Integración (proceso único)

Decisión: **dos repos, conectados por un archivo JSON**, no una sola app (el
validador necesita credenciales de Cooper y su API; LabFlow es sin backend).

- **Etapa 1 (hecha, en cooper-validador)**: `cooper-validar validar ... --labflow X.json`
  genera un JSON que se importa con el "Importar JSON" de siempre. Formato
  `cooper-validador/labflow-v1`: `{ formato, community }`.
  - Fuentes (decidido con el usuario): **Cooper** define la estructura
    (puertas, zonas, controlador de cada equipo); **la planilla** manda en lo
    que QA usa en terreno (nombre del equipo, sentido, relés, puerto). Lo que
    está en un solo lado va igual, con "(solo en planilla)" / "(solo en
    Cooper)" en el `label`.
  - Multivalidación por puerta desde registros encadenados; el señalizador
    pasa a `signalLightEnabled` de su LPR; PDA/Desk sin puerta ni relé
    (Desk/PDA según la planilla, si no, PDA); la App activa el módulo `remoto`.
  - Tipo de puerta, Anti-Passback, Cancelar Invitación, Invitaciones/Carnet,
    técnico e instalador se siguen completando a mano.
  - El resultado viaja en `community.cooperValidation`: `{ formato,
    generadoEl, recinto, conPlanilla, equiposCooper, equiposPlanilla,
    errores, advertencias, listoParaQA, hallazgos: [{regla, severidad,
    mensaje, donde, sugerencia}], avisosPlanilla, notasExportacion }`.
- **Etapa 2 (hecha, en LabFlow)** — lógica en `src/utils/cooperValidation.js`,
  panel en `src/components/CooperValidationPanel.jsx`:
  - **Fase 0 en el Dashboard**: fecha, Cooper vs planilla, errores y
    advertencias. Sin validación muestra cómo obtenerla.
  - **Bloqueo y resolución en LabFlow**: con errores pendientes el checklist,
    las sesiones de prueba y "Cerrar proyecto" quedan bloqueados
    (`isBlockedByValidation` → `readOnly`). Si un error no requiere volver a
    correr el validador (ej. controlador offline que solo estaba apagado), se
    puede marcar como solucionado en el panel de Fase 0 (`resolvedFindings`,
    con motivo opcional y sincronizado con su Observación General) para
    desbloquear sin reimportar. El estado técnico (APTO/NO APTO…) **no** se
    toca: sigue siendo derivado puro de las pruebas.
  - **Reimportar el mismo recinto** (solo cuando el JSON trae
    `formato: cooper-validador/labflow-v1`, mismo `cooperValidation.recinto.id`,
    no cerrado) pregunta si actualizar la comunidad existente
    (`mergeReimportedCommunity`): topología nueva del validador + se conserva
    lo hecho a mano (técnico, instalador, módulos, tipo de puerta,
    Anti-Passback, Cancelar Invitación, Desk/PDA, cámara IP, lector de carnet,
    tiempos). Los resultados no se pierden porque el validador genera ids
    **estables** de puertas (`door-c{idPuertaCooper}`) y equipos
    (`{tipo}-{identificador}@{puerta}`). La validación anterior queda en
    `community.cooperValidationHistory` (resumen).
  - **Hallazgos como Observaciones Generales**: cada ERROR pasa a una
    observación de Proceso/Documentación (`source: 'cooper-validador'`,
    `findingKey`). Al reimportar, las que ya no aparecen se marcan Resueltas
    con `resolvedNote`; las advertencias no se convierten.
  - **Reporte (pantalla y PDF)**: sección "Fase 0 · Configuración en Cooper"
    (`getValidationReportText`) antes de "Tiempo de pruebas".
- **Etapa 3 (opcional)**: servicio local que le dé a LabFlow un botón
  "Validar en Cooper", si el paso por archivo resulta molesto.

## Qué adjuntarle a la sesión de IA nueva

1. **Este archivo completo.**
2. Si la sesión tiene acceso al repo, con esto alcanza: que lea
   `deviceCatalog.jsx`, `checklist.js`, `App.jsx` y `report.js`.
3. Si **no** tiene acceso al repo: adjuntar además esos cuatro archivos.
4. Decirle a la IA **qué tarea puntual** se quiere en esa sesión.
