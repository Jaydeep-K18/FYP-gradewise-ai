import { describe, expect, it } from 'vitest';
import { findQuote, segmentTranscript } from './transcript';

describe('transcript segmentation', () => {
  it('marks [illegible] spans', () => {
    expect(segmentTranscript('force [illegible] mass')).toEqual([
      { kind: 'text', text: 'force ' },
      { kind: 'illegible', text: '[illegible]' },
      { kind: 'text', text: ' mass' },
    ]);
  });

  it('highlights a quoted phrase, tolerating case and whitespace', () => {
    expect(findQuote('A body stays\nat rest.', 'stays at rest')).toEqual([7, 20]);
    const segs = segmentTranscript('A body Stays at rest [illegible]', 'stays at rest');
    expect(segs.map((s) => s.kind)).toEqual(['text', 'highlight', 'text', 'illegible']);
  });

  it('falls back to plain segments when the quote is not present', () => {
    expect(segmentTranscript('hello', 'goodbye')).toEqual([{ kind: 'text', text: 'hello' }]);
    expect(findQuote('hello', '   ')).toBeNull();
  });
});
