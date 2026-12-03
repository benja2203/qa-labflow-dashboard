import React, { useState } from 'react';
import { ChevronDown, ChevronRight, DatabaseZap, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  formatValidationDate,
  getCooperValidation,
  getValidationErrors,
  getValidationWarnings,
} from '../utils/cooperValidation.js';

function FindingList({ findings, tone }) {
  const classes = tone === 'error'
    ? 'border-red-200 bg-white text-red-900'
    : 'border-amber-200 bg-white text-amber-900';

  return (
    <ul className="mt-2 space-y-2">
      {findings.map((finding, index) => (
        <li key={`${finding.regla}-${index}`} className={`rounded-lg border p-3 text-xs ${classes}`}>
          <div className="font-bold">
            <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">{finding.regla}</span>
            {finding.mensaje}
          </div>
          {finding.donde && <div className="mt-1 text-slate-500">Dónde: {finding.donde}</div>}
          {finding.sugerencia && <div className="mt-0.5 text-slate-600">Qué hacer: {finding.sugerencia}</div>}
        </li>
      ))}
    </ul>
  );
}

// Fase 0: resultado de cooper-validador. Con errores, la instalación no está
// lista para probar y el checklist queda bloqueado hasta reimportar una
// validación sin errores.
export default function CooperValidationPanel({ community }) {
  const validation = getCooperValidation(community);
  const errors = getValidationErrors(validation);
  const warnings = getValidationWarnings(validation);
  const [showErrors, setShowErrors] = useState(true);
  const [showWarnings, setShowWarnings] = useState(false);

  if (!validation) {
    return (
      <div className="mt-5 flex items-start gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-500">
        <DatabaseZap className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <span className="font-black text-slate-600">Fase 0 · Configuración en Cooper:</span>{' '}
          sin validación registrada. Para registrarla, corre cooper-validador con <code className="rounded bg-white px-1">--labflow</code> e importa el JSON que genera.
        </div>
      </div>
    );
  }

  const blocked = errors.length > 0;
  const history = community.cooperValidationHistory || [];

  return (
    <section className={`mt-5 rounded-xl border p-4 ${blocked ? 'border-red-300 bg-red-50' : 'border-green-200 bg-green-50'}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className={`rounded-lg p-2 ${blocked ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
            {blocked ? <ShieldAlert className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
          </div>
          <div>
            <h3 className={`text-sm font-black uppercase tracking-wide ${blocked ? 'text-red-800' : 'text-green-800'}`}>
              Fase 0 · Configuración en Cooper
            </h3>
            <p className={`mt-0.5 text-sm font-semibold ${blocked ? 'text-red-900' : 'text-green-900'}`}>
              {blocked
                ? `No lista para probar: ${errors.length} error(es) de configuración.`
                : `Lista para probar: sin errores de configuración${warnings.length ? ` (${warnings.length} advertencia(s) para revisar)` : ''}.`}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Validada el {formatValidationDate(validation.generadoEl)}
              {' · '}{validation.conPlanilla ? 'Cooper contra la planilla' : 'solo Cooper (sin planilla)'}
              {' · '}{validation.equiposCooper ?? '?'} equipos en Cooper
              {validation.conPlanilla ? ` · ${validation.equiposPlanilla ?? '?'} en la planilla` : ''}
              {history.length > 0 ? ` · validación nº ${history.length + 1}` : ''}
            </p>
          </div>
        </div>
      </div>

      {blocked && (
        <p className="mt-3 rounded-lg border border-red-200 bg-white p-3 text-xs font-semibold leading-5 text-red-800">
          Las pruebas están bloqueadas. Servicio técnico debe corregir estos errores en Cooper; después se vuelve a correr
          el validador con <code>--labflow</code> y se importa el JSON nuevo aquí (se actualiza esta misma comunidad, sin perder avance).
          Los errores también quedaron como Observaciones Generales de Proceso/Documentación.
        </p>
      )}

      {errors.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowErrors(value => !value)}
            className="flex items-center gap-1 text-xs font-black text-red-800"
          >
            {showErrors ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            Errores ({errors.length})
          </button>
          {showErrors && <FindingList findings={errors} tone="error" />}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowWarnings(value => !value)}
            className="flex items-center gap-1 text-xs font-black text-amber-800"
          >
            {showWarnings ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            Advertencias ({warnings.length})
          </button>
          {showWarnings && <FindingList findings={warnings} tone="warning" />}
        </div>
      )}
    </section>
  );
}
