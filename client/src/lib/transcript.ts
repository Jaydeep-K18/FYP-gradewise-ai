export type SegmentKind = 'text' | 'illegible' | 'highlight';
export interface Segment {
  kind: SegmentKind;
  text: string;
}

const ILLEGIBLE = /(\[illegible\])/gi;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Locate a quoted phrase in the transcription, tolerating case and whitespace differences. */
export function findQuote(text: string, quote: string): [number, number] | null {
  const q = quote.trim();
  if (!q) return null;
  const direct = text.toLowerCase().indexOf(q.toLowerCase());
  if (direct >= 0) return [direct, direct + q.length];
  const pattern = q.split(/\s+/).map(escapeRegExp).join('\\s+');
  const m = new RegExp(pattern, 'i').exec(text);
  return m ? [m.index, m.index + m[0].length] : null;
}

function splitIllegible(text: string): Segment[] {
  return text
    .split(ILLEGIBLE)
    .filter((p) => p.length > 0)
    .map((p): Segment => ({ kind: /^\[illegible\]$/i.test(p) ? 'illegible' : 'text', text: p }));
}

/** Break a transcription into plain / [illegible] / highlighted pieces for rendering. */
export function segmentTranscript(text: string, highlight: string | null = null): Segment[] {
  const range = highlight ? findQuote(text, highlight) : null;
  if (!range) return splitIllegible(text);
  const [s, e] = range;
  return [
    ...splitIllegible(text.slice(0, s)),
    { kind: 'highlight', text: text.slice(s, e) },
    ...splitIllegible(text.slice(e)),
  ];
}
