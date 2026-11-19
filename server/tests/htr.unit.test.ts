import type { ExtractedAnswer } from '@gradewise/shared';
import { describe, expect, it } from 'vitest';
import { associate, isPageFurniture, labelKey, matchLabel, type PagedLine } from '../src/pipeline/htr';
import { routeReview, type RoutingInput } from '../src/pipeline/routing';
import { levenshtein } from '../src/services/htrDataset';

let n = 0;
const line = (text: string, page = 1, confidence = 0.9): PagedLine => ({
  index: ++n,
  page,
  box: [n * 10, 50, n * 10 + 8, 950],
  text,
  meanLogprob: Math.log(confidence),
  minProb: confidence,
  confidence,
  lowConfidence: confidence < 0.6,
  flags: [],
});
const qs = (...labels: string[]) => labels.map((label) => ({ label }));

describe('question labels', () => {
  it('normalises assessment labels', () => {
    expect(labelKey('Q1')).toBe('1');
    expect(labelKey('2(a)')).toBe('2a');
    expect(labelKey('Question 3')).toBe('3');
    expect(labelKey('Essay')).toBeNull();
  });

  it('recognises written question markers and strips them from the answer', () => {
    expect(matchLabel('Q.2) Photosynthesis is')).toEqual({ key: '2', strength: 'strong', rest: 'Photosynthesis is' });
    expect(matchLabel('Ans 3: The cell')).toMatchObject({ key: '3', strength: 'strong', rest: 'The cell' });
    expect(matchLabel('Que 4 b) energy')).toMatchObject({ key: '4b', strength: 'strong' });
    expect(matchLabel('2) Compression reduces')).toMatchObject({ key: '2', strength: 'weak', rest: 'Compression reduces' });
    expect(matchLabel('The answer is 2) maybe')).toBeNull();
  });
});

describe('associate', () => {
  it('assigns lines to the question named by explicit markers, across pages', () => {
    const r = associate(qs('1', '2'), [line('Q1 Plants make food'), line('using sunlight'), line('Q2 Mitochondria', 2), line('release energy', 2)]);
    expect(r.answers[0]!.texts).toEqual(['Plants make food', 'using sunlight']);
    expect(r.answers[0]!.labelMatch).toBe('explicit');
    expect(r.answers[1]!.texts).toEqual(['Mitochondria', 'release energy']);
    expect(r.answers[1]!.lines.map((l) => l.page)).toEqual([2, 2]);
    expect(r.unassigned).toEqual([]);
  });

  it('treats a numbered list inside an answer as text, not as a new question', () => {
    const r = associate(qs('1', '2', '3'), [
      line('Q3 Advantages:'),
      line('1) reduces bandwidth'),
      line('2) reduces storage'),
    ]);
    expect(r.answers[2]!.texts).toEqual(['Advantages:', '1) reduces bandwidth', '2) reduces storage']);
    expect(r.answers[0]!.labelMatch).toBe('missing');
    expect(r.answers[1]!.labelMatch).toBe('missing');
  });

  it('on papers with only bare numbers, a number starts the next unstarted question (marked inferred)', () => {
    const r = associate(qs('1', '2'), [line('1) first answer'), line('• a point'), line('2. second answer')]);
    expect(r.answers[0]!.texts).toEqual(['first answer', '• a point']);
    expect(r.answers[1]!.texts).toEqual(['second answer']);
    expect(r.answers[1]!.labelMatch).toBe('inferred');
  });

  it('ignores bare numbers once the paper uses explicit question markers', () => {
    const r = associate(qs('1', '2', '3', '4'), [line('Q4) Explain modulation'), line('1) Compression reduces data'), line('2) Filtering removes noise')]);
    expect(r.answers[3]!.texts).toEqual(['Explain modulation', '1) Compression reduces data', '2) Filtering removes noise']);
    expect(r.answers[1]!.lines).toEqual([]);
  });

  it('accepts margin numbers split onto their own line, only in sequence', () => {
    const r = associate(qs('1', '2', '3', '4'), [
      line('Name and roll no'),
      line('1'),
      line('Differentiate image classification'),
      line('4'), // stray digit inside answer 1: not the next question, stays text
      line('classification labels the whole image'),
      line('2'),
      line('Explain the face recognition pipeline'),
      line('3)'),
      line('Traffic sign recognition'),
    ]);
    expect(r.unassigned.map((l) => l.text)).toEqual(['Name and roll no']);
    expect(r.answers[0]!.texts).toEqual(['Differentiate image classification', '4', 'classification labels the whole image']);
    expect(r.answers[1]!.texts).toEqual(['Explain the face recognition pipeline']);
    expect(r.answers[2]!.texts).toEqual(['Traffic sign recognition']);
    expect(r.answers[0]!.labelMatch).toBe('inferred');
    expect(r.answers[3]!.lines).toEqual([]);
  });

  it('keeps text before any marker unassigned instead of guessing', () => {
    const r = associate(qs('1', '2'), [line('Name and roll no'), line('Q2 only this')]);
    expect(r.unassigned.map((l) => l.text)).toEqual(['Name and roll no']);
    expect(r.answers[0]!.lines).toEqual([]);
  });

  it('gives every line to a single-question assessment when no marker is written', () => {
    const r = associate(qs('1'), [line('An essay'), line('continues here')]);
    expect(r.answers[0]!.texts).toEqual(['An essay', 'continues here']);
    expect(r.answers[0]!.labelMatch).toBe('inferred');
  });
});

describe('page furniture', () => {
  const at = (text: string, y0: number, y1: number) => ({ text, box: [y0, 50, y1, 900] as [number, number, number, number] });
  it('drops notebook headers and edge page numbers but keeps answer text', () => {
    expect(isPageFurniture(at('Date', 20, 40))).toBe(true);
    expect(isPageFurniture(at('classmate )', 15, 35))).toBe(true);
    expect(isPageFurniture(at('(page', 30, 50))).toBe(true);
    expect(isPageFurniture(at('7', 950, 970))).toBe(true);
    expect(isPageFurniture(at('2', 400, 420))).toBe(false); // a question number mid-page
    expect(isPageFurniture(at('Data is processed on the page by the model', 20, 40))).toBe(false);
    expect(isPageFurniture(at('Dates of the experiment were fixed', 500, 520))).toBe(false);
  });
});

describe('routing with HTR confidence', () => {
  const base = (over: Partial<ExtractedAnswer>): RoutingInput => ({
    answer: {
      questionId: 'a'.repeat(24),
      found: true,
      text: 'x',
      pages: [1],
      regions: [],
      legibility: 'clear',
      labelMatch: 'explicit',
      illegibleSpans: 0,
      notes: '',
      readAgreement: null,
      secondReadText: null,
      ...over,
    },
    pageQuality: [],
    maxMarks: 2,
    aiStatus: 'ok',
    aiError: null,
    isMock: false,
    criteria: [],
    runMarks: [1],
    criterionDisagreement: false,
    marksAdjusted: false,
    selfReportedConfidence: null,
  });
  const rec = (low: number, calibrated = false) => ({ engine: 'htr' as const, model: 'm', meanConfidence: 0.8, minConfidence: 0.3, lowConfidenceLines: low, calibrated });
  const lines = (k: number) => Array.from({ length: k }, () => ({ page: 1, box: [0, 0, 1, 1] as [number, number, number, number], text: 't', confidence: 0.9, lowConfidence: false }));

  it('flags low-confidence lines and says when confidence is uncalibrated', () => {
    const r = routeReview(base({ legibility: 'partly_legible', recognition: rec(1), lines: lines(10) }));
    const reason = r.reasons.find((x) => x.code === 'LOW_RECOGNITION_CONFIDENCE');
    expect(reason?.level).toBe('recommended');
    expect(reason?.message).toContain('not calibrated');
    expect(r.signals.lowConfidenceLines).toBe(1);
    expect(r.reasons.some((x) => x.code === 'EXTRACTION_PARTLY_LEGIBLE')).toBe(false);
  });

  it('requires review when many lines are uncertain', () => {
    const r = routeReview(base({ legibility: 'partly_legible', recognition: rec(3, true), lines: lines(8) }));
    expect(r.level).toBe('required');
  });
});

describe('levenshtein', () => {
  it('counts character edits', () => {
    expect(levenshtein('memtorship', 'membership')).toBe(2);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(levenshtein('same', 'same')).toBe(0);
  });
});
