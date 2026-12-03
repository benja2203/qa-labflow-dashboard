// Integración con cooper-validador (Fase 0: configuración en Cooper).
//
// El validador exporta un JSON que se importa con "Importar JSON". Trae la
// topología y, dentro de la comunidad, `cooperValidation` con el resultado
// de la revisión de Cooper vs planilla. Este archivo concentra todo lo que
// LabFlow hace con eso:
//   - bloquear las pruebas mientras haya errores de configuración;
//   - reimportar el mismo recinto actualizando la comunidad existente, sin
//     perder resultados ni lo que se completó a mano;
//   - convertir los errores en Observaciones Generales de Proceso/Documentación
//     y marcarlas Resueltas cuando una validación posterior ya no los trae.

import { PROCESS_SCOPE } from '../constants/observationScopes.js';

export const COOPER_VALIDATION_FORMAT = 'cooper-validador/labflow-v1';
export const COOPER_OBSERVATION_SOURCE = 'cooper-validador';
const MAX_HISTORY = 20;

export function getCooperValidation(community) {
  const validation = community?.cooperValidation;
  return validation && typeof validation === 'object' ? validation : null;
}

export function getValidationErrors(validation) {
  return (validation?.hallazgos || []).filter(finding => finding.severidad === 'ERROR');
}

export function getValidationWarnings(validation) {
  return (validation?.hallazgos || []).filter(finding => finding.severidad !== 'ERROR');
}

// Con errores de configuración la instalación no está lista para probar: el
// checklist queda bloqueado hasta reimportar una validación sin errores.
export function isBlockedByCooperValidation(community) {
  const validation = getCooperValidation(community);
  return Boolean(validation && Number(validation.errores) > 0);
}

export function getRecintoId(community) {
  return getCooperValidation(community)?.recinto?.id ?? null;
}

// Comunidad ya existente del mismo recinto de Cooper (para actualizarla en
// vez de duplicarla al reimportar).
export function findCommunityForRecinto(communities, recintoId) {
  if (recintoId === null || recintoId === undefined) return null;
  return communities.find(community => getRecintoId(community) === recintoId) || null;
}

// --- Reimportación ------------------------------------------------------

const MANUAL_INSTANCE_FIELDS = [
  'cameraEnabled', 'cameraIp', 'cardReaderEnabled', 'actionSeconds',
  'signalLightEnabled', 'signalLightRelay', 'signalLightSeconds',
];
const GUARD_TYPES = ['guardDesk', 'guardPda'];

function indexInstances(community) {
  const index = {};
  (community.nodes || []).forEach(node => {
    (node.peripherals || []).forEach(peripheral => {
      (peripheral.instances || []).forEach(instance => {
        index[`${node.id}|${instance.id}`] = { type: peripheral.type, instance };
      });
    });
  });
  return index;
}

// La topología nueva viene del validador (Cooper + planilla), pero se
// conserva lo que QA completó a mano en LabFlow y que el validador no
// conoce: técnico/instalador, módulos, tipo de puerta, Anti-Passback,
// Cancelar Invitación, Desk vs PDA, cámara IP, lector de carnet, tiempos.
// Los ids de puertas y equipos que genera el validador son estables, así que
// los resultados de pruebas ya marcados siguen pegados a su equipo.
export function mergeReimportedCommunity(existing, imported) {
  const previousInstances = indexInstances(existing);
  const previousDoorTypes = {};
  (existing.nodes || []).forEach(node => (node.doors || []).forEach(door => {
    previousDoorTypes[door.id] = door.type;
  }));

  const nodes = (imported.nodes || []).map(node => {
    const peripheralsByType = {};

    (node.peripherals || []).forEach(peripheral => {
      (peripheral.instances || []).forEach(instance => {
        const previous = previousInstances[`${node.id}|${instance.id}`];
        let type = peripheral.type;
        const merged = { ...instance };

        if (previous) {
          // Si QA cambió PDA <-> Desk a mano, se respeta (Cooper no los distingue).
          if (GUARD_TYPES.includes(type) && GUARD_TYPES.includes(previous.type)) type = previous.type;
          MANUAL_INSTANCE_FIELDS.forEach(field => {
            const value = previous.instance[field];
            if (value !== undefined && value !== '' && value !== false && !merged[field]) merged[field] = value;
          });
        }

        if (!peripheralsByType[type]) peripheralsByType[type] = [];
        peripheralsByType[type].push(merged);
      });
    });

    return {
      ...node,
      doors: (node.doors || []).map(door => ({
        ...door,
        type: previousDoorTypes[door.id] || door.type,
      })),
      peripherals: Object.entries(peripheralsByType).map(([type, instances]) => ({
        type,
        qty: instances.length,
        instances,
      })),
    };
  });

  const doorIds = new Set(nodes.flatMap(node => (node.doors || []).map(door => door.id)));
  const keepDoors = ids => (Array.isArray(ids) ? ids.filter(id => doorIds.has(id)) : []);
  const previousRules = existing.rules || {};
  const importedRules = imported.rules || {};
  const multivalidationDoorIds = [...new Set([
    ...keepDoors(importedRules.multivalidationDoorIds),
    ...keepDoors(previousRules.multivalidationDoorIds),
  ])];

  const previousValidation = getCooperValidation(existing);
  const history = [
    ...(existing.cooperValidationHistory || []),
    ...(previousValidation ? [summarizeValidation(previousValidation)] : []),
  ].slice(-MAX_HISTORY);

  return {
    ...existing,
    nodes,
    modules: [...new Set([...(existing.modules || []), ...(imported.modules || [])])],
    rules: {
      ...previousRules,
      antipassbackDoorIds: keepDoors(previousRules.antipassbackDoorIds),
      cancelInvitationDoorIds: keepDoors(previousRules.cancelInvitationDoorIds),
      multivalidation: multivalidationDoorIds.length > 0 || Boolean(previousRules.multivalidation),
      multivalidationDoorIds,
    },
    cooperValidation: imported.cooperValidation,
    cooperValidationHistory: history,
  };
}

export function summarizeValidation(validation) {
  return {
    generadoEl: validation.generadoEl,
    errores: Number(validation.errores) || 0,
    advertencias: Number(validation.advertencias) || 0,
    conPlanilla: Boolean(validation.conPlanilla),
  };
}

// --- Hallazgos como Observaciones Generales -----------------------------

function findingKey(finding) {
  return `${finding.regla}|${finding.mensaje}`;
}

// Cada ERROR del validador pasa a ser una Observación General de
// Proceso/Documentación (es un problema de la instalación, no del hardware).
// En una validación posterior: los que siguen se dejan como están, los
// nuevos se agregan y los que ya no aparecen se marcan Resueltos. Las
// advertencias no se convierten (pueden ser intencionales; quedan en la Fase 0).
export function syncCooperObservations(observations = [], validation, now = new Date().toISOString()) {
  if (!validation) return observations;

  const errors = getValidationErrors(validation);
  const currentKeys = new Set(errors.map(findingKey));
  const existingKeys = new Set();

  const updated = observations.map(observation => {
    if (observation.source !== COOPER_OBSERVATION_SOURCE) return observation;
    existingKeys.add(observation.findingKey);
    if (currentKeys.has(observation.findingKey) || observation.status === 'resolved') return observation;
    return {
      ...observation,
      status: 'resolved',
      resolvedNote: `Ya no aparece en la validación del ${formatValidationDate(validation.generadoEl)}`,
      updatedAt: now,
    };
  });

  const added = errors
    .filter(finding => !existingKeys.has(findingKey(finding)))
    .map((finding, index) => ({
      id: `obs-cooper-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
      title: `[${finding.regla}] Configuración Cooper: ${finding.mensaje}`,
      description: [
        finding.donde && `Dónde: ${finding.donde}`,
        finding.sugerencia && `Qué hacer: ${finding.sugerencia}`,
      ].filter(Boolean).join('\n'),
      scope: [PROCESS_SCOPE.id],
      status: 'pending',
      source: COOPER_OBSERVATION_SOURCE,
      findingKey: findingKey(finding),
      createdAt: now,
      updatedAt: now,
    }));

  return [...updated, ...added];
}

export function formatValidationDate(value) {
  if (!value) return 'fecha desconocida';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('es-CL', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

// Texto de una línea para el reporte (pantalla y PDF).
export function getValidationReportText(community) {
  const validation = getCooperValidation(community);
  if (!validation) {
    return 'No se registró una validación de la configuración en Cooper (cooper-validador) para esta comunidad.';
  }
  const errors = Number(validation.errores) || 0;
  const warnings = Number(validation.advertencias) || 0;
  const source = validation.conPlanilla ? 'Cooper contra la planilla de configuración' : 'Cooper (sin planilla)';
  const result = errors > 0
    ? `${errors} error(es) de configuración pendientes: la instalación no estaba lista para probar`
    : `sin errores de configuración${warnings ? ` (${warnings} advertencia(s) revisadas)` : ''}`;
  const previous = community.cooperValidationHistory || [];
  const withErrors = previous.filter(entry => entry.errores > 0).length;
  const history = previous.length > 0
    ? ` Se validó ${previous.length + 1} veces${withErrors ? `; ${withErrors === 1 ? 'una de las anteriores tenía' : `${withErrors} de las anteriores tenían`} errores` : ''}.`
    : '';
  return `Configuración validada en ${source} el ${formatValidationDate(validation.generadoEl)}: ${result}.${history}`;
}
