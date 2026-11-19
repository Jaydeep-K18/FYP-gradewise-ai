import type {
  CriterionResult,
  ExtractedAnswer,
  PageQuality,
  ReviewLevel,
  ReviewReason,
  ReviewReasonCode,
  ReviewSignals,
} from '@gradewise/shared';

/**
 * Review routing.
 *
 * Decides how urgently a teacher should look at an AI suggestion, using
 * signals measured by the system rather than the model's opinion of itself:
 * transcription legibility, HTR line confidence (or read-agreement for the vision baseline), whether quoted evidence really
 * occurs in the answer, agreement between repeated grading runs, and
 * structural checks. The model's self-reported confidence is used only as a
 * weak, clearly-labelled extra.
 *
 * Every threshold here is PROVISIONAL: chosen by reasoning, not yet calibrated
 * against teacher-marked data. They are named constants so the evaluation
 * scripts can sweep them.
 */
export const ROUTING_THRESHOLDS = {
  /** Read agreement below this → required review. */
  readAgreementRequired: 0.6,
  /** Read agreement below this → recommended review. */
  readAgreementRecommended: 0.85,
  /** This many [illegible] markers in one answer → required review. */
  illegibleSpansRequired: 3,
  /** Grading runs differing by at least this share of the question's marks (min 1 mark) → required. */
  gradingSpreadRequiredShare: 0.25,
  /** HTR: this many low-confidence lines in one answer → required review. */
  lowConfidenceLinesRequired: 3,
  /** HTR: this share of an answer's lines with low confidence → required review. */
  lowConfidenceShareRequired: 0.25,
} as const;

export interface RoutingInput {
  answer: ExtractedAnswer;
  pageQuality: PageQuality[];
  maxMarks: number;
  aiStatus: 'ok' | 'failed';
  aiError: string | null;
  isMock: boolean;
  criteria: CriterionResult[];
  /** Total suggested marks from each independent grading run. */
  runMarks: number[];
  /** True when repeated runs disagreed on any single criterion. */
  criterionDisagreement: boolean;
  marksAdjusted: boolean;
  selfReportedConfidence: 'high' | 'medium' | 'low' | null;
}

export interface RoutingResult {
  level: ReviewLevel;
  reasons: ReviewReason[];
  signals: ReviewSignals;
}

const STAGE: Record<ReviewReasonCode, ReviewReason['stage']> = {
  EXTRACTION_ILLEGIBLE: 'extraction',
  EXTRACTION_PARTLY_LEGIBLE: 'extraction',
  EXTRACTION_READS_DISAGREE: 'extraction',
  LOW_RECOGNITION_CONFIDENCE: 'extraction',
  ANSWER_NOT_FOUND: 'extraction',
  QUESTION_MATCH_INFERRED: 'extraction',
  PAGE_QUALITY_POOR: 'extraction',
  WRITING_NOT_READ: 'extraction',
  EVIDENCE_NOT_IN_ANSWER: 'grading',
  EVIDENCE_MISSING: 'grading',
  GRADING_RUNS_DISAGREE: 'grading',
  CRITERION_UNDETERMINED: 'grading',
  MARKS_ADJUSTED: 'grading',
  LOW_SELF_REPORTED_CONFIDENCE: 'grading',
  AI_OUTPUT_INVALID: 'system',
  MOCK_PROVIDER: 'system',
};

export function routeReview(input: RoutingInput): RoutingResult {
  const { answer, criteria, runMarks, maxMarks } = input;
  const reasons: ReviewReason[] = [];
  const add = (code: ReviewReasonCode, level: ReviewReason['level'], message: string, criterionId: string | null = null) => {
    reasons.push({ code, level, stage: STAGE[code], message, criterionId });
  };
  const T = ROUTING_THRESHOLDS;

  /* ---- extraction-stage signals ---- */
  if (!answer.found) {
    add('ANSWER_NOT_FOUND', 'recommended', 'No answer to this question was found on the paper. Check the scan to confirm it was not attempted.');
  } else {
    const rec = answer.recognition?.engine === 'htr' ? answer.recognition : null;
    if (rec) {
      // Our own recogniser: per-line confidence replaces "[illegible]" markers and the second read.
      const total = answer.lines?.length ?? 0;
      const note = rec.calibrated ? '' : ' (line confidence is not calibrated yet)';
      if (answer.legibility === 'illegible') {
        add('EXTRACTION_ILLEGIBLE', 'required', `The handwriting recogniser was unsure about most lines of this answer${note}. Read it from the scan.`);
      } else if (rec.lowConfidenceLines > 0) {
        const many = rec.lowConfidenceLines >= T.lowConfidenceLinesRequired || rec.lowConfidenceLines / Math.max(total, 1) >= T.lowConfidenceShareRequired;
        add(
          'LOW_RECOGNITION_CONFIDENCE',
          many ? 'required' : 'recommended',
          `The handwriting recogniser was unsure about ${rec.lowConfidenceLines} of ${total} line${total === 1 ? '' : 's'}${note}. Check the highlighted lines against the scan.`,
        );
      }
    } else if (answer.legibility === 'illegible') {
      add('EXTRACTION_ILLEGIBLE', 'required', 'Most of this answer could not be read from the scan.');
    } else if (answer.legibility === 'partly_legible' || answer.illegibleSpans > 0) {
      const many = answer.illegibleSpans >= T.illegibleSpansRequired;
      add(
        'EXTRACTION_PARTLY_LEGIBLE',
        many ? 'required' : 'recommended',
        answer.illegibleSpans > 0
          ? `${answer.illegibleSpans} part${answer.illegibleSpans === 1 ? '' : 's'} of this answer could not be read.`
          : 'Some words in this answer were hard to read.',
      );
    }
    if (answer.readAgreement !== null && answer.readAgreement < T.readAgreementRecommended) {
      const low = answer.readAgreement < T.readAgreementRequired;
      add(
        'EXTRACTION_READS_DISAGREE',
        low ? 'required' : 'recommended',
        `Two independent readings of the handwriting agree on only ${Math.round(answer.readAgreement * 100)}% of the words.`,
      );
    }
    if (answer.labelMatch === 'inferred') {
      add('QUESTION_MATCH_INFERRED', 'recommended', 'The student did not write a question number here; the answer was matched to this question by position or content.');
    }
    const poorPages = input.pageQuality.filter((p) => p.quality === 'poor' && answer.pages.includes(p.page));
    if (poorPages.length > 0) {
      const issues = [...new Set(poorPages.flatMap((p) => p.issues))].slice(0, 3).join(', ');
      add('PAGE_QUALITY_POOR', 'recommended', `Poor scan quality on page ${poorPages.map((p) => p.page).join(', ')}${issues ? ` (${issues})` : ''}.`);
    }
    // The segmenter saw writing on these pages that did not end up in any recognised line: part of
    // this answer may be missing from the transcript. Which answer it belongs to is unknown, so every
    // answer on the page is flagged.
    const unread = input.pageQuality.filter((p) => p.unreadWriting != null && answer.pages.includes(p.page));
    if (unread.length > 0) {
      add(
        'WRITING_NOT_READ',
        'recommended',
        `Some writing was not placed in any recognised line (${unread.map((p) => `about ${Math.round((p.unreadWriting ?? 0) * 100)}% of page ${p.page}`).join(', ')}). Check the scan for text missing from the transcript.`,
      );
    }
  }

  /* ---- grading-stage signals ---- */
  let evidenceTotal = 0;
  let evidenceVerified = 0;
  if (input.aiStatus === 'failed') {
    add('AI_OUTPUT_INVALID', 'required', input.aiError ?? 'The AI could not produce a valid evaluation for this answer. Grade it manually.');
  } else {
    for (const c of criteria) {
      evidenceTotal += c.evidence.length;
      const verified = c.evidence.filter((e) => e.verified).length;
      evidenceVerified += verified;
      if (c.verdict === 'cannot_determine') {
        add('CRITERION_UNDETERMINED', 'required', 'The AI could not judge this criterion from the answer.', c.criterionId);
      }
      if (c.awardedMarks > 0 && c.evidence.length === 0) {
        add('EVIDENCE_MISSING', 'required', 'Marks were suggested for this criterion without any supporting quote from the answer.', c.criterionId);
      } else if (c.evidence.length > verified) {
        const noneVerified = verified === 0 && c.awardedMarks > 0;
        add(
          'EVIDENCE_NOT_IN_ANSWER',
          noneVerified ? 'required' : 'recommended',
          noneVerified
            ? 'None of the quotes the AI cited for this criterion appear in the student’s answer.'
            : 'A quote the AI cited for this criterion does not appear in the student’s answer.',
          c.criterionId,
        );
      }
    }
    if (input.marksAdjusted) {
      add('MARKS_ADJUSTED', 'required', 'The AI returned marks outside the rubric’s limits; they were corrected to fit the rubric.');
    }
    const spread = runMarks.length > 1 ? Math.max(...runMarks) - Math.min(...runMarks) : 0;
    if (runMarks.length > 1 && (spread > 0 || input.criterionDisagreement)) {
      const large = spread >= Math.max(1, maxMarks * T.gradingSpreadRequiredShare);
      add(
        'GRADING_RUNS_DISAGREE',
        large ? 'required' : 'recommended',
        spread > 0
          ? `Repeated grading of this answer gave different totals (${runMarks.join(' vs ')}).`
          : 'Repeated grading gave the same total but split the marks differently across criteria.',
      );
    }
    if (input.selfReportedConfidence === 'low') {
      add('LOW_SELF_REPORTED_CONFIDENCE', 'recommended', 'The AI reported low confidence in this evaluation.');
    }
  }
  if (input.isMock) {
    add('MOCK_PROVIDER', 'required', 'Produced by the mock AI provider for testing. This is not a real evaluation of the paper.');
  }

  const level: ReviewLevel = reasons.some((r) => r.level === 'required')
    ? 'required'
    : reasons.length > 0
      ? 'recommended'
      : 'routine';

  /* ---- provisional risk ordering (sorting only; not a probability) ---- */
  const spread = runMarks.length > 1 ? Math.max(...runMarks) - Math.min(...runMarks) : null;
  let safe = 1;
  for (const r of reasons) safe *= r.level === 'required' ? 0.4 : 0.75;
  if (answer.readAgreement !== null) safe *= 0.5 + 0.5 * answer.readAgreement;
  if (answer.recognition?.minConfidence != null) safe *= 0.5 + 0.5 * answer.recognition.minConfidence;
  if (evidenceTotal > 0) safe *= 0.6 + 0.4 * (evidenceVerified / evidenceTotal);
  if (spread !== null && maxMarks > 0) safe *= 1 - 0.5 * Math.min(1, spread / maxMarks);
  const riskScore = Math.round((1 - safe) * 1000) / 1000;

  return {
    level,
    reasons,
    signals: {
      legibility: answer.legibility,
      labelMatch: answer.labelMatch,
      illegibleSpans: answer.illegibleSpans,
      readAgreement: answer.readAgreement,
      recognitionMinConfidence: answer.recognition?.minConfidence ?? null,
      lowConfidenceLines: answer.recognition?.lowConfidenceLines ?? 0,
      evidenceTotal,
      evidenceVerified,
      gradingRuns: runMarks.length,
      gradingSpread: spread,
      marksAdjusted: input.marksAdjusted,
      riskScore,
    },
  };
}
