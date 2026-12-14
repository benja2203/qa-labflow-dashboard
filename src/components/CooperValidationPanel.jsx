import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  DatabaseZap,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  formatValidationDate,
  getCooperValidation,
  getFindingKey,
  getFindingResolution,
  getManuallyResolvedValidationErrors,
  getUnresolvedValidationErrors,
  getValidationErrors,
  getValidationWarnings,
} from '../utils/cooperValidation.js';

function InlineResolutionEditor({ label, onCancel, onConfirm }) {
  const [note, setNote] = useState('');

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 sm:flex-row sm:items-center">
      <input
        type="text"
        autoFocus
        value={note}
        onChange={event => setNote(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') {
            event.preventDefault();
            onConfirm(note);
          } else if (event.key === 'Escape') {
            onCancel();
          }
        }}
        placeholder="Motivo opcional (ej: Controlador encendido en laboratorio)"
        className="flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 placeholder-slate-400 outline-none focus:border-green-500 focus:ring-2 focus:ring-green-500/30"
      />
      <div className="flex shrink-0 items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-2.5 py-1.5 text-[11px] font-black text-slate-500 hover:bg-slate-200/70"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => onConfirm(note)}
          className="inline-flex items-center gap-1 rounded-md bg-green-600 px-2.5 py-1.5 text-[11px] font-black text-white transition-colors hover:bg-green-700"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {label}
        </button>
      </div>
    </div>
  );
}

function FindingList({
  findings,
  tone,
  validation,
  readOnly = false,
  onResolveFinding,
  onUnresolveFinding,
}) {
  const [editingKey, setEditingKey] = useState(null);

  return (
    <ul className="mt-2 space-y-2">
      {findings.map((finding, index) => {
        const key = getFindingKey(finding);
        const resolution = tone === 'error' ? getFindingResolution(validation, finding) : null;
        const isResolved = Boolean(resolution);
        const isEditing = editingKey === key;

        const classes = tone !== 'error'
          ? 'border-amber-200 bg-white text-amber-900'
          : isResolved
            ? 'border-green-200 bg-white/90 text-slate-700'
            : 'border-red-200 bg-white text-red-900';

        return (
          <li key={`${finding.regla}-${index}`} className={`rounded-lg border p-3 text-xs ${classes}`}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 font-bold">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                    {finding.regla}
                  </span>
                  {isResolved && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-green-100 px-2 py-0.5 text-[10px] font-black text-green-700">
                      <CheckCircle2 className="h-3 w-3" />
                      Solucionado en LabFlow
                    </span>
                  )}
                  <span className={isResolved ? 'line-through decoration-slate-400 text-slate-600' : ''}>
                    {finding.mensaje}
                  </span>
                </div>
                {finding.donde && <div className="mt-1 text-slate-500">Dónde: {finding.donde}</div>}
                {finding.sugerencia && !isResolved && (
                  <div className="mt-0.5 text-slate-600">Qué hacer: {finding.sugerencia}</div>
                )}
                {isResolved && (
                  <div className="mt-1 text-[11px] font-semibold text-green-700">
                    {resolution.note
                      ? `Nota: ${resolution.note}`
                      : 'Verificado/solucionado sin volver a correr el validador'}
                    {resolution.resolvedAt ? ` · ${formatValidationDate(resolution.resolvedAt)}` : ''}
                  </div>
                )}
              </div>

              {tone === 'error' && !readOnly && (
                <div className="shrink-0">
                  {isResolved ? (
                    <button
                      type="button"
                      onClick={() => onUnresolveFinding?.(finding)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-black text-slate-600 transition-colors hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Desmarcar
                    </button>
                  ) : !isEditing && (
                    <button
                      type="button"
                      onClick={() => setEditingKey(key)}
                      className="inline-flex items-center gap-1 rounded-md border border-green-300 bg-green-50 px-2.5 py-1 text-[11px] font-black text-green-800 transition-colors hover:bg-green-100"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Marcar solucionado
                    </button>
                  )}
                </div>
              )}
            </div>

            {tone === 'error' && !readOnly && !isResolved && isEditing && (
              <InlineResolutionEditor
                label="Confirmar"
                onCancel={() => setEditingKey(null)}
                onConfirm={note => {
                  onResolveFinding?.(finding, note);
                  setEditingKey(null);
                }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

// Fase 0: resultado de cooper-validador. Con errores pendientes, la instalación
// queda bloqueada hasta reimportar una validación sin errores o marcar los
// hallazgos puntuales como solucionados en LabFlow (ej. controlador offline que
// solo estaba apagado).
export default function CooperValidationPanel({
  community,
  readOnly = false,
  onResolveFindings,
  onUnresolveFinding,
}) {
  const validation = getCooperValidation(community);
  const allErrors = getValidationErrors(validation);
  const unresolvedErrors = getUnresolvedValidationErrors(validation);
  const resolvedErrors = getManuallyResolvedValidationErrors(validation);
  const warnings = getValidationWarnings(validation);
  const [showErrors, setShowErrors] = useState(true);
  const [showWarnings, setShowWarnings] = useState(false);
  const [resolvingAll, setResolvingAll] = useState(false);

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

  const blocked = allErrors.length > 0
    ? unresolvedErrors.length > 0
    : Number(validation.errores) > 0;
  const history = community.cooperValidationHistory || [];

  let statusLine;
  if (blocked) {
    const pendingCount = unresolvedErrors.length || Number(validation.errores) || 0;
    const resolvedPart = resolvedErrors.length > 0
      ? ` (${resolvedErrors.length} ya marcado(s) como solucionado(s) en LabFlow)`
      : '';
    statusLine = `No lista para probar: ${pendingCount} error(es) pendiente(s)${resolvedPart}.`;
  } else if (resolvedErrors.length > 0) {
    const warningsPart = warnings.length ? ` · ${warnings.length} advertencia(s) para revisar` : '';
    statusLine = `Lista para probar: ${resolvedErrors.length} hallazgo(s) marcado(s) como solucionado(s) en LabFlow${warningsPart}.`;
  } else {
    statusLine = `Lista para probar: sin errores de configuración${warnings.length ? ` (${warnings.length} advertencia(s) para revisar)` : ''}.`;
  }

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
              {statusLine}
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
          Las pruebas están bloqueadas. Si es un error de configuración, servicio técnico debe corregirlo en Cooper y
          puedes reimportar el JSON con <code>--labflow</code> (actualiza esta misma comunidad sin perder avance). Si el
          hallazgo no requiere volver a correr el validador (ej. controlador que estaba apagado/offline), puedes
          marcarlo abajo como <strong>Marcar solucionado</strong> para desbloquear.
        </p>
      )}

      {allErrors.length > 0 && (
        <div className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowErrors(value => !value)}
              className={`flex items-center gap-1 text-xs font-black ${blocked ? 'text-red-800' : 'text-green-800'}`}
            >
              {showErrors ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              Hallazgos de error ({unresolvedErrors.length} pendiente{unresolvedErrors.length === 1 ? '' : 's'}
              {resolvedErrors.length > 0 ? `, ${resolvedErrors.length} solucionado${resolvedErrors.length === 1 ? '' : 's'}` : ''})
            </button>

            {!readOnly && unresolvedErrors.length > 1 && !resolvingAll && (
              <button
                type="button"
                onClick={() => setResolvingAll(true)}
                className="inline-flex items-center gap-1 rounded-md border border-green-300 bg-white px-2.5 py-1 text-[11px] font-black text-green-800 transition-colors hover:bg-green-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Marcar todos como solucionados ({unresolvedErrors.length})
              </button>
            )}
          </div>

          {!readOnly && resolvingAll && unresolvedErrors.length > 0 && (
            <InlineResolutionEditor
              label={`Solucionar todos (${unresolvedErrors.length})`}
              onCancel={() => setResolvingAll(false)}
              onConfirm={note => {
                onResolveFindings?.(unresolvedErrors, note);
                setResolvingAll(false);
              }}
            />
          )}

          {showErrors && (
            <FindingList
              findings={allErrors}
              tone="error"
              validation={validation}
              readOnly={readOnly}
              onResolveFinding={(finding, note) => onResolveFindings?.([finding], note)}
              onUnresolveFinding={onUnresolveFinding}
            />
          )}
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
          {showWarnings && <FindingList findings={warnings} tone="warning" validation={validation} readOnly={readOnly} />}
        </div>
      )}
    </section>
  );
}
