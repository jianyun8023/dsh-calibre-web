import { APPLY_ACTION, UPDATE_ACTION, DECISIONS_ACTION } from '../shared/protocol.mjs';
import { CalibreError } from '../domain/calibre-error.mjs';
import { applyFixes, parseDetails as parseFixes } from '../application/apply-fixes.mjs';
import { applyChanges, parseDetails as parseChanges } from '../application/propose-changes.mjs';
import { applyDecisions, parseDetails as parseDecisions, parseChoices } from '../application/decisions.mjs';

// DSH owns authorization, the decision record and retries. Each kind checks its
// own switches and selection before accessing the current Calibre connection.
function cardKind({ runtime, actionCards, onWritten = () => {} }, {
  action, label, parse, statusGuidance, prepare, execute, resultFields = ['applied', 'unverified', 'skipped'],
}) {
  return {
    action,
    details: {
      safeParse(value) {
        const data = parse(value);
        return data ? { success: true, data } : { success: false, error: new Error('Invalid Calibre ' + label + ' card') };
      },
    },
    verbs: { apply: { global: true, writes: true } },
    openPhases: ['failed'],
    statusGuidance,
    statusFields: [...resultFields, 'error'],
    async act(agent, proposal, verb, payload) {
      if (verb !== 'apply') return { status: 'refused', reason: 'unavailable' };
      const previous = actionCards.view(agent.session).decisions?.[proposal.cardId];
      if (previous && previous.phase !== 'failed') return { status: 'settled', decision: previous };
      const selection = prepare(runtime, proposal.details, payload);
      if (selection.error) return { status: 'refused', reason: selection.error };
      let client;
      try { client = runtime.client(); } catch { return { status: 'refused', reason: 'not_configured' }; }
      let outcome;
      try {
        outcome = await execute({ client, details: proposal.details, ...selection });
      } catch (failure) {
        const error = failure instanceof CalibreError ? failure.code : 'unreachable';
        const empty = Object.fromEntries(resultFields.map(key => [key, []]));
        outcome = { phase: 'failed', ...empty, error };
      }
      const { phase, ...data } = outcome;
      if (phase === 'applied' || phase === 'partial') onWritten();
      const record = { cardId: proposal.cardId, action, phase, data };
      actionCards.record(agent, record);
      return { status: 'settled', decision: record };
    },
  };
}

export function applyFixesKind(services) {
  return cardKind(services, {
    action: APPLY_ACTION, label: 'fix', parse: parseFixes,
    statusGuidance: 'Calibre fix cards report the books written after the user confirmed them; audit again to see the library as it is now.',
    prepare: runtime => runtime.allowWrites() ? {} : { error: 'writes_disabled' },
    execute: args => applyFixes({ ...args, rules: services.runtime.rules() }),
  });
}

export function updateMetadataKind(services) {
  return cardKind(services, {
    action: UPDATE_ACTION, label: 'metadata', parse: parseChanges,
    statusGuidance: 'Calibre metadata cards report the fields written after the user confirmed them; skipped fields changed in Calibre meanwhile or failed.',
    prepare(runtime, details, payload) {
      if (!runtime.allowWrites()) return { error: 'writes_disabled' };
      const offered = details.changes.map(c => c.field);
      const fields = Array.isArray(payload?.fields) ? payload.fields.filter(f => offered.includes(f)) : offered;
      return fields.length ? { fields } : { error: 'nothing_selected' };
    },
    execute: applyChanges,
  });
}

export function decisionsKind(services) {
  return cardKind(services, {
    action: DECISIONS_ACTION, label: 'decision', parse: parseDecisions,
    resultFields: ['deleted', 'updated', 'kept', 'skipped'],
    statusGuidance: 'Calibre decision cards report what the user chose and what was done: deleted books went to Calibre\'s trash; skipped books changed meanwhile, failed, or were the last copy of a group.',
    prepare(runtime, details, payload) {
      const parsed = parseChoices(details, payload);
      if (parsed.error) return parsed;
      const choices = [...parsed.choices.values()];
      if (choices.includes('delete') && !runtime.allowDeletes()) return { error: 'deletes_disabled' };
      if (choices.includes('update') && !runtime.allowWrites()) return { error: 'writes_disabled' };
      return parsed;
    },
    execute: applyDecisions,
  });
}
