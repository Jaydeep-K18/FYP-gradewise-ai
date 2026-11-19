import { isMarkStep, sumMarks } from '@gradewise/shared';
import type { DecisionInput, Evaluation } from '@gradewise/shared';
import { parseMarks } from './rubric';

export type DecisionMode = 'edit' | 'reject';
export type MarksEntry = 'criteria' | 'direct';

export interface DecisionFormState {
  mode: DecisionMode;
  entry: MarksEntry;
  /** criterionId → marks text */
  criteria: Record<string, string>;
  /** Direct final mark text */
  direct: string;
  comment: string;
}

export interface DecisionErrors {
  direct?: string;
  criteria: Record<string, string>;
}

export type DecisionBuild = { ok: true; input: DecisionInput } | { ok: false; errors: DecisionErrors };

export function canApprove(ev: Evaluation): boolean {
  return ev.ai.status === 'ok' && ev.ai.suggestedMarks !== null;
}

/** Edit and criterion-level entry are only possible when the AI produced criterion rows. */
export function hasCriteria(ev: Evaluation): boolean {
  return ev.ai.status === 'ok' && ev.ai.criteria.length > 0;
}

/** Starting values: the AI's suggestion, so the teacher edits rather than retypes. */
export function initialDecisionState(ev: Evaluation, mode: DecisionMode): DecisionFormState {
  const criteria: Record<string, string> = {};
  for (const c of ev.ai.criteria) criteria[c.criterionId] = String(c.awardedMarks);
  return {
    mode,
    entry: mode === 'edit' && hasCriteria(ev) ? 'criteria' : 'direct',
    criteria,
    direct: ev.ai.suggestedMarks !== null && mode === 'edit' ? String(ev.ai.suggestedMarks) : '',
    comment: '',
  };
}

export function criteriaSum(ev: Evaluation, state: DecisionFormState): number {
  return sumMarks(ev.ai.criteria.map((c) => parseMarks(state.criteria[c.criterionId] ?? '') ?? 0));
}

function markError(text: string, max: number): string | null {
  const n = parseMarks(text);
  if (n === null) return text.trim() === '' ? 'Enter the marks' : 'Enter a number';
  if (n < 0) return 'Marks cannot be negative';
  if (n > max) return `Cannot be more than ${max}`;
  if (!isMarkStep(n)) return 'Use steps of 0.5';
  return null;
}

export function buildApprove(ev: Evaluation, comment: string): DecisionBuild {
  if (!canApprove(ev)) return { ok: false, errors: { direct: 'There is no AI suggestion to approve', criteria: {} } };
  return { ok: true, input: { action: 'approve', comment: comment.trim() } };
}

/** Validate the edit / reject form and produce the request body. */
export function buildDecision(ev: Evaluation, state: DecisionFormState): DecisionBuild {
  const errors: DecisionErrors = { criteria: {} };
  const comment = state.comment.trim();
  const action = state.mode === 'edit' ? 'edit' : 'reject';

  if (state.entry === 'criteria' && state.mode === 'edit') {
    for (const c of ev.ai.criteria) {
      const err = markError(state.criteria[c.criterionId] ?? '', c.maxMarks);
      if (err) errors.criteria[c.criterionId] = err;
    }
    if (Object.keys(errors.criteria).length > 0) return { ok: false, errors };
    const criteriaMarks = ev.ai.criteria.map((c) => ({
      criterionId: c.criterionId,
      marks: parseMarks(state.criteria[c.criterionId] ?? '') ?? 0,
    }));
    const finalMarks = sumMarks(criteriaMarks.map((c) => c.marks));
    if (finalMarks > ev.maxMarks) {
      errors.direct = `Criteria add up to more than the maximum of ${ev.maxMarks}`;
      return { ok: false, errors };
    }
    return { ok: true, input: { action, finalMarks, criteriaMarks, comment } };
  }

  const err = markError(state.direct, ev.maxMarks);
  if (err) {
    errors.direct = err;
    return { ok: false, errors };
  }
  return { ok: true, input: { action, finalMarks: parseMarks(state.direct) ?? 0, comment } };
}
