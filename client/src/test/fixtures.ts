import type { Evaluation } from '@gradewise/shared';

const id = (n: number): string => n.toString(16).padStart(24, '0');

/** An evaluation with two criteria (2 + 3 marks) and an AI suggestion of 4. */
export function makeEvaluation(over: Partial<Evaluation> = {}): Evaluation {
  return {
    id: id(1),
    assessmentId: id(2),
    submissionId: id(3),
    questionId: id(4),
    questionLabel: '1',
    maxMarks: 5,
    ai: {
      status: 'ok',
      provider: 'test',
      model: 'test-model',
      promptVersion: 'v1',
      isMock: false,
      suggestedMarks: 4,
      criteria: [
        { criterionId: id(10), maxMarks: 2, awardedMarks: 2, verdict: 'met', explanation: 'ok', evidence: [] },
        { criterionId: id(11), maxMarks: 3, awardedMarks: 2, verdict: 'partially_met', explanation: 'partly', evidence: [] },
      ],
      summary: '',
      selfReportedConfidence: 'medium',
      runMarks: [4],
      error: null,
      generatedAt: '2026-01-01T00:00:00Z',
    },
    review: {
      level: 'routine',
      reasons: [],
      signals: {
        legibility: 'clear',
        labelMatch: 'explicit',
        illegibleSpans: 0,
        readAgreement: null,
        evidenceTotal: 0,
        evidenceVerified: 0,
        gradingRuns: 1,
        gradingSpread: null,
        marksAdjusted: false,
        riskScore: 0.1,
      },
    },
    decision: { status: 'pending', finalMarks: null, criteriaMarks: [], comment: '', decidedById: null, decidedByName: null, decidedAt: null },
    updatedAt: '2026-01-01T00:00:00Z',
    ...over,
  };
}

export const CRITERION_A = id(10);
export const CRITERION_B = id(11);
