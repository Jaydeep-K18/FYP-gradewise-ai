import {
  type AgreementStats,
  type InsightsResponse,
  REVIEW_REASON_LABELS,
  type ResultRow,
  type ResultsResponse,
  type ReviewLevel,
  type ReviewQueueItem,
  type ReviewQueueResponse,
  type ReviewReasonCode,
  sumMarks,
} from '@gradewise/shared';
import type { Types } from 'mongoose';
import { Assessment, Evaluation, type IAssessment, type IEvaluation, Submission } from '../models';

type AssessmentLean = IAssessment & { _id: Types.ObjectId };
const round = (n: number, dp = 3) => Math.round(n * 10 ** dp) / 10 ** dp;

/* -------------------------------------------------------------- results */

export async function buildResults(assessment: AssessmentLean): Promise<ResultsResponse> {
  const [submissions, evaluations] = await Promise.all([
    Submission.find({ assessment: assessment._id }).sort({ studentId: 1, studentName: 1, createdAt: 1 }).lean(),
    Evaluation.find({ assessment: assessment._id }).lean(),
  ]);
  const bySubmission = new Map<string, Map<string, IEvaluation>>();
  for (const e of evaluations) {
    const key = String(e.submission);
    if (!bySubmission.has(key)) bySubmission.set(key, new Map());
    bySubmission.get(key)?.set(String(e.questionId), e);
  }
  const maxTotal = sumMarks(assessment.questions.map((q) => q.maxMarks));
  const rows: ResultRow[] = submissions.map((s) => {
    const evals = bySubmission.get(String(s._id)) ?? new Map<string, IEvaluation>();
    const questions = assessment.questions.map((q) => {
      const e = evals.get(String(q._id));
      return {
        questionId: String(q._id),
        label: q.label,
        maxMarks: q.maxMarks,
        suggestedMarks: e?.ai.suggestedMarks ?? null,
        // Only a recorded teacher decision produces a final mark.
        finalMarks: e && e.decision.status !== 'pending' ? e.decision.finalMarks : null,
        decisionStatus: e?.decision.status ?? ('pending' as const),
      };
    });
    const decided = questions.filter((q) => q.finalMarks !== null).length;
    const complete = decided === questions.length && questions.length > 0;
    const finalTotal = complete ? sumMarks(questions.map((q) => q.finalMarks ?? 0)) : null;
    return {
      submissionId: String(s._id),
      studentName: s.studentName,
      studentId: s.studentId,
      status: s.status,
      questions,
      maxTotal,
      finalTotal,
      percentage: finalTotal !== null && maxTotal > 0 ? round((finalTotal / maxTotal) * 100, 1) : null,
      decided,
      questionsTotal: questions.length,
    };
  });
  const totals = rows.map((r) => r.finalTotal).filter((t): t is number => t !== null);
  return {
    rows,
    summary: {
      students: rows.length,
      finalized: totals.length,
      average: totals.length ? round(totals.reduce((a, b) => a + b, 0) / totals.length, 2) : null,
      highest: totals.length ? Math.max(...totals) : null,
      lowest: totals.length ? Math.min(...totals) : null,
      maxTotal,
    },
  };
}

/** Quote a CSV cell and neutralise spreadsheet formula injection. */
function csvCell(value: string | number | null): string {
  if (value === null) return '';
  let s = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function resultsToCsv(assessment: AssessmentLean, results: ResultsResponse): string {
  const header = [
    'Student ID',
    'Student name',
    ...assessment.questions.map((q) => `Q${q.label} (/${q.maxMarks})`),
    'Total',
    'Out of',
    'Percentage',
    'Status',
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const row of results.rows) {
    lines.push(
      [
        row.studentId,
        row.studentName,
        ...row.questions.map((q) => q.finalMarks),
        row.finalTotal,
        row.maxTotal,
        row.percentage,
        row.finalTotal !== null ? 'Final (teacher approved)' : `Incomplete (${row.decided}/${row.questionsTotal} approved)`,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}

/* ------------------------------------------------------------- insights */

function agreement(evals: IEvaluation[]): AgreementStats {
  // Compare only where both an AI suggestion and a teacher decision exist.
  const pairs = evals
    .filter((e) => e.decision.status !== 'pending' && e.decision.finalMarks !== null && e.ai.status === 'ok' && e.ai.suggestedMarks !== null)
    .map((e) => ({ diff: Math.abs((e.decision.finalMarks as number) - (e.ai.suggestedMarks as number)), status: e.decision.status }));
  const n = pairs.length;
  if (n === 0) return { n: 0, meanAbsoluteError: null, exactAgreement: null, withinOneMark: null, overrideRate: null };
  return {
    n,
    meanAbsoluteError: round(pairs.reduce((a, p) => a + p.diff, 0) / n),
    exactAgreement: round(pairs.filter((p) => p.diff === 0).length / n),
    withinOneMark: round(pairs.filter((p) => p.diff <= 1).length / n),
    overrideRate: round(pairs.filter((p) => p.diff !== 0 || p.status === 'rejected').length / n),
  };
}

export async function buildInsights(assessment: AssessmentLean): Promise<InsightsResponse> {
  const [evals, submissions] = await Promise.all([
    Evaluation.find({ assessment: assessment._id }).lean(),
    Submission.find({ assessment: assessment._id }).select('status processingMs').lean(),
  ]);
  const levels: ReviewLevel[] = ['required', 'recommended', 'routine'];
  const codes = [...new Set(evals.flatMap((e) => e.review.reasons.map((r) => r.code)))] as ReviewReasonCode[];
  const count = (pred: (e: IEvaluation) => boolean) => evals.filter(pred).length;
  const timed = submissions.map((s) => s.processingMs).filter((ms): ms is number => typeof ms === 'number');
  let quotes = 0;
  let verified = 0;
  for (const e of evals) {
    for (const c of e.ai.criteria ?? []) {
      quotes += c.evidence.length;
      verified += c.evidence.filter((q) => q.verified).length;
    }
  }
  return {
    overall: agreement(evals),
    byReviewLevel: levels.map((level) => ({ level, ...agreement(evals.filter((e) => e.review.level === level)) })),
    byQuestion: assessment.questions.map((q) => ({
      questionId: String(q._id),
      label: q.label,
      ...agreement(evals.filter((e) => String(e.questionId) === String(q._id))),
    })),
    byReason: codes.map((code) => ({
      code,
      label: REVIEW_REASON_LABELS[code] ?? code,
      ...agreement(evals.filter((e) => e.review.reasons.some((r) => r.code === code))),
    })),
    decisions: {
      approved: count((e) => e.decision.status === 'approved'),
      edited: count((e) => e.decision.status === 'edited'),
      rejected: count((e) => e.decision.status === 'rejected'),
      pending: count((e) => e.decision.status === 'pending'),
    },
    routing: {
      required: count((e) => e.review.level === 'required'),
      recommended: count((e) => e.review.level === 'recommended'),
      routine: count((e) => e.review.level === 'routine'),
    },
    evidence: { quotes, verified },
    processing: {
      submissions: submissions.length,
      failed: submissions.filter((s) => s.status === 'failed').length,
      averageSecondsPerSubmission: timed.length ? round(timed.reduce((a, b) => a + b, 0) / timed.length / 1000, 1) : null,
    },
  };
}

/* --------------------------------------------------------- review queue */

const LEVEL_ORDER: Record<ReviewLevel, number> = { required: 0, recommended: 1, routine: 2 };

export async function buildReviewQueue(
  owner: Types.ObjectId,
  opts: { assessmentId?: Types.ObjectId; status: 'pending' | 'decided' | 'all'; level?: ReviewLevel; limit: number },
): Promise<ReviewQueueResponse> {
  const base: Record<string, unknown> = { owner };
  if (opts.assessmentId) base.assessment = opts.assessmentId;
  if (opts.status === 'pending') base['decision.status'] = 'pending';
  if (opts.status === 'decided') base['decision.status'] = { $ne: 'pending' };

  const [evals, countRows] = await Promise.all([
    Evaluation.find({ ...base, ...(opts.level ? { 'review.level': opts.level } : {}) })
      .select('assessment submission questionId questionLabel maxMarks ai.suggestedMarks review decision.status order')
      .lean(),
    Evaluation.aggregate<{ _id: ReviewLevel; n: number }>([{ $match: base }, { $group: { _id: '$review.level', n: { $sum: 1 } } }]),
  ]);
  evals.sort(
    (a, b) =>
      LEVEL_ORDER[a.review.level] - LEVEL_ORDER[b.review.level] ||
      (b.review.signals?.riskScore ?? 0) - (a.review.signals?.riskScore ?? 0) ||
      String(a.submission).localeCompare(String(b.submission)) ||
      a.order - b.order,
  );
  const page = evals.slice(0, opts.limit);
  const [subs, assessments] = await Promise.all([
    Submission.find({ _id: { $in: [...new Set(page.map((e) => String(e.submission)))] } }).select('studentName studentId').lean(),
    Assessment.find({ _id: { $in: [...new Set(page.map((e) => String(e.assessment)))] } }).select('title').lean(),
  ]);
  const subById = new Map(subs.map((s) => [String(s._id), s]));
  const titleById = new Map(assessments.map((a) => [String(a._id), a.title]));

  const items: ReviewQueueItem[] = page.map((e) => {
    const top = e.review.reasons.find((r) => r.level === 'required') ?? e.review.reasons[0];
    return {
      evaluationId: String(e._id),
      assessmentId: String(e.assessment),
      assessmentTitle: titleById.get(String(e.assessment)) ?? '',
      submissionId: String(e.submission),
      studentName: subById.get(String(e.submission))?.studentName ?? '',
      studentId: subById.get(String(e.submission))?.studentId ?? '',
      questionId: String(e.questionId),
      questionLabel: e.questionLabel,
      maxMarks: e.maxMarks,
      suggestedMarks: e.ai?.suggestedMarks ?? null,
      level: e.review.level,
      reasonCodes: [...new Set(e.review.reasons.map((r) => r.code))],
      topReason: top?.message ?? null,
      riskScore: e.review.signals?.riskScore ?? 0,
      decisionStatus: e.decision.status,
    };
  });
  const counts = { required: 0, recommended: 0, routine: 0 };
  for (const row of countRows) if (row._id in counts) counts[row._id] = row.n;
  return { items, counts };
}
