import { describe, expect, it } from 'vitest';
import { CRITERION_A, CRITERION_B, makeEvaluation } from '@/test/fixtures';
import { buildApprove, buildDecision, canApprove, criteriaSum, initialDecisionState } from './decision';

describe('approve', () => {
  it('accepts the suggested marks without sending marks of its own', () => {
    const built = buildApprove(makeEvaluation(), '  looks right ');
    expect(built).toEqual({ ok: true, input: { action: 'approve', comment: 'looks right' } });
  });

  it('is unavailable when the AI failed', () => {
    const ev = makeEvaluation();
    ev.ai = { ...ev.ai, status: 'failed', suggestedMarks: null, criteria: [], error: 'boom' };
    expect(canApprove(ev)).toBe(false);
    expect(buildApprove(ev, '').ok).toBe(false);
  });
});

describe('edit with criterion marks', () => {
  it('starts from the AI suggestion', () => {
    const state = initialDecisionState(makeEvaluation(), 'edit');
    expect(state.entry).toBe('criteria');
    expect(state.criteria[CRITERION_A]).toBe('2');
    expect(state.direct).toBe('4');
  });

  it('sets the final mark to the sum of the criterion marks', () => {
    const ev = makeEvaluation();
    const state = { ...initialDecisionState(ev, 'edit'), criteria: { [CRITERION_A]: '1.5', [CRITERION_B]: '3' } };
    expect(criteriaSum(ev, state)).toBe(4.5);
    const built = buildDecision(ev, state);
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.input.action).toBe('edit');
      expect(built.input.finalMarks).toBe(4.5);
      expect(built.input.criteriaMarks).toEqual([
        { criterionId: CRITERION_A, marks: 1.5 },
        { criterionId: CRITERION_B, marks: 3 },
      ]);
    }
  });

  it('bounds each criterion by its own maximum and requires half steps', () => {
    const ev = makeEvaluation();
    const state = { ...initialDecisionState(ev, 'edit'), criteria: { [CRITERION_A]: '2.5', [CRITERION_B]: '1.2' } };
    const built = buildDecision(ev, state);
    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.errors.criteria[CRITERION_A]).toMatch(/more than 2/);
      expect(built.errors.criteria[CRITERION_B]).toMatch(/0\.5/);
    }
  });
});

describe('direct final mark', () => {
  it('accepts a direct edit', () => {
    const ev = makeEvaluation();
    const built = buildDecision(ev, { ...initialDecisionState(ev, 'edit'), entry: 'direct', direct: '3.5' });
    expect(built).toMatchObject({ ok: true, input: { action: 'edit', finalMarks: 3.5 } });
  });
});

describe('reject', () => {
  it('requires the teacher to enter marks', () => {
    const ev = makeEvaluation();
    const state = initialDecisionState(ev, 'reject');
    expect(state.entry).toBe('direct');
    expect(state.direct).toBe('');
    const built = buildDecision(ev, state);
    expect(built.ok).toBe(false);
    if (!built.ok) expect(built.errors.direct).toBe('Enter the marks');
  });

  it('records the teacher marks and comment, allowing zero', () => {
    const ev = makeEvaluation();
    const built = buildDecision(ev, { ...initialDecisionState(ev, 'reject'), direct: '0', comment: ' blank answer ' });
    expect(built).toEqual({ ok: true, input: { action: 'reject', finalMarks: 0, comment: 'blank answer' } });
  });

  it('refuses marks above the question maximum or below zero', () => {
    const ev = makeEvaluation();
    const base = initialDecisionState(ev, 'reject');
    const over = buildDecision(ev, { ...base, direct: '5.5' });
    const under = buildDecision(ev, { ...base, direct: '-1' });
    expect(over.ok).toBe(false);
    expect(under.ok).toBe(false);
  });

  it('works when the AI failed (no criteria to edit)', () => {
    const ev = makeEvaluation();
    ev.ai = { ...ev.ai, status: 'failed', suggestedMarks: null, criteria: [], error: 'x' };
    const state = initialDecisionState(ev, 'edit');
    expect(state.entry).toBe('direct');
    expect(buildDecision(ev, { ...state, direct: '2' })).toMatchObject({ ok: true, input: { action: 'edit', finalMarks: 2 } });
  });
});
