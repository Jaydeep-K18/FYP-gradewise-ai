import { htrReadsLanguage, type Extraction } from '@gradewise/shared';
import { getAiProvider } from '../ai';
import type { AiProvider } from '../ai/types';
import { config } from '../config';
import { logger } from '../logger';
import { Assessment, Evaluation, Submission } from '../models';
import { getStorage } from '../storage';
import { extractAnswers } from './extract';
import { extractWithHtr, HtrServiceError, scriptNotSupportedExtraction, type HtrProgress } from './htr';
import { gradeAnswers } from './grade';
import { normalizeText } from './text';

/** Thrown for problems that retrying will not fix; the job is marked failed immediately. */
export class PermanentProcessingError extends Error {}

function identitiesConflict(recorded: string, detected: string | null): boolean {
  if (!recorded || !detected) return false;
  const a = normalizeText(recorded).replace(/\s/g, '');
  const b = normalizeText(detected).replace(/\s/g, '');
  if (!a || !b) return false;
  return !(a === b || a.includes(b) || b.includes(a));
}

/**
 * Process one student's paper: extraction → grading → review routing.
 *
 * Safe to run more than once for the same submission:
 *  - a stored extraction is reused, so a retry after a grading failure does not re-read the paper;
 *  - evaluations are upserted per (submission, question), so no duplicates are created;
 *  - evaluations that already carry a teacher decision are never overwritten.
 * The AI never sets a final mark and never moves a paper to `finalized` on its own.
 */
export async function processSubmission(submissionId: string, providerOverride?: AiProvider): Promise<void> {
  const provider = providerOverride ?? getAiProvider();
  const started = Date.now();

  const submission = await Submission.findById(submissionId);
  if (!submission) throw new PermanentProcessingError('Submission no longer exists');
  const assessment = await Assessment.findById(submission.assessment);
  if (!assessment) throw new PermanentProcessingError('Assessment no longer exists');
  if (assessment.questions.length === 0) throw new PermanentProcessingError('The assessment has no questions');
  if (submission.files.length === 0) throw new PermanentProcessingError('The submission has no files');

  /* ---- stage 1: document processing ---- */
  let extraction: Extraction | null = submission.extraction;
  if (!extraction) {
    await Submission.updateOne({ _id: submission._id }, { $set: { status: 'extracting', error: null, progress: null } });
    const storage = getStorage();
    const files = await Promise.all(
      submission.files.map(async (f) => {
        try {
          return { mimeType: f.mimeType, name: f.originalName, data: await storage.getBuffer(f.storageKey) };
        } catch (err) {
          throw new PermanentProcessingError(`The uploaded file "${f.originalName}" is missing from storage`, { cause: err });
        }
      }),
    );
    if (config.htr.engine === 'htr' && !provider.isMock && !htrReadsLanguage(assessment.answerLanguage)) {
      // The handwriting model reads English only: rather than grade a misreading of Hindi, Marathi or
      // Gujarati, every answer goes to the teacher, who can read the scan or type the answer in.
      extraction = scriptNotSupportedExtraction(assessment.questions, submission.pages.length);
    } else if (config.htr.engine === 'htr' && !provider.isMock) {
      try {
        // Page-by-page reading progress for the batch view (written only when it changes).
        let last = '';
        const onProgress = (p: HtrProgress) => {
          const key = `${p.pagesRead}/${p.pages}/${p.waiting}`;
          if (key === last) return;
          last = key;
          void Submission.updateOne({ _id: submission._id }, { $set: { progress: { ...p, updatedAt: new Date() } } }).catch(() => undefined);
        };
        extraction = await extractWithHtr(assessment.questions, files, submission.pages, onProgress);
      } catch (err) {
        if (err instanceof HtrServiceError && err.permanent) throw new PermanentProcessingError(err.message, { cause: err });
        throw err;
      }
    } else {
      // Labelled baseline: a vision LLM reads the scan (or the mock provider in tests).
      extraction = await extractAnswers(provider, assessment.questions, files, submission.pages, { secondRead: config.grading.secondRead });
    }

    const identity: Record<string, unknown> = {};
    const hasRecordedIdentity = submission.identitySource === 'teacher' || Boolean(submission.studentId) || Boolean(submission.studentName);
    if (!hasRecordedIdentity && (extraction.detectedStudentName || extraction.detectedStudentId)) {
      identity.studentName = extraction.detectedStudentName ?? '';
      identity.studentId = extraction.detectedStudentId ?? '';
      identity.identitySource = 'detected';
      identity.identityMismatch = false;
    } else {
      // Never silently replace a recorded identity: flag the conflict for the teacher instead.
      identity.identityMismatch =
        identitiesConflict(submission.studentName, extraction.detectedStudentName) ||
        identitiesConflict(submission.studentId, extraction.detectedStudentId);
    }
    await Submission.updateOne({ _id: submission._id }, { $set: { extraction, ...identity } });
  }

  /* ---- stage 2: rubric grading + review routing ---- */
  await Submission.updateOne({ _id: submission._id }, { $set: { status: 'grading', progress: null } });
  const answersById = new Map(extraction.answers.map((a) => [a.questionId, a]));
  const items = assessment.questions.map((question) => {
    const answer = answersById.get(String(question._id));
    if (!answer) throw new PermanentProcessingError('Stored extraction does not match the assessment questions');
    return { question, answer };
  });
  const graded = await gradeAnswers(provider, items, extraction.pageQuality, {
    runs: config.grading.runs,
    questionsPerCall: config.grading.questionsPerCall,
    concurrency: config.grading.concurrency,
    answerLanguage: assessment.answerLanguage ?? 'en',
  });

  for (const [order, question] of assessment.questions.entries()) {
    const result = graded.get(String(question._id));
    if (!result) continue;
    try {
      await Evaluation.updateOne(
        { submission: submission._id, questionId: question._id, 'decision.status': 'pending' },
        {
          $set: {
            owner: submission.owner,
            assessment: assessment._id,
            questionLabel: question.label,
            order,
            maxMarks: question.maxMarks,
            ai: result.ai,
            review: result.review,
          },
          // On first insert the filter supplies decision.status = "pending"; fill in the rest explicitly.
          $setOnInsert: {
            'decision.finalMarks': null,
            'decision.criteriaMarks': [],
            'decision.comment': '',
            'decision.decidedBy': null,
            'decision.decidedByName': null,
            'decision.decidedAt': null,
          },
        },
        { upsert: true },
      );
    } catch (err) {
      // Duplicate key = an evaluation with a teacher decision already exists. Keep the teacher's decision.
      if ((err as { code?: number }).code !== 11000) throw err;
    }
  }

  const pending = await Evaluation.countDocuments({ submission: submission._id, 'decision.status': 'pending' });
  await Submission.updateOne(
    { _id: submission._id },
    {
      $set: {
        status: pending === 0 ? 'finalized' : 'needs_review',
        error: null,
        processedAt: new Date(),
        processingMs: Date.now() - started,
      },
    },
  );
  logger.info({ submissionId, ms: Date.now() - started, questions: assessment.questions.length }, 'submission processed');
}
