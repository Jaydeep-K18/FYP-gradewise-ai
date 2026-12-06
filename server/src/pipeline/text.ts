/**
 * Deterministic text utilities used for the non-self-reported review signals:
 * agreement between two transcriptions, and verification that quoted evidence
 * really occurs in the student's answer.
 */

export const ILLEGIBLE_MARKER = '[illegible]';

/**
 * Lower-case, strip punctuation and collapse whitespace so comparisons ignore formatting.
 * Combining marks (\p{M}) are kept: in Devanagari and Gujarati they are the vowel signs and virama,
 * so dropping them would cut Hindi, Marathi and Gujarati words into fragments.
 */
export function normalizeText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\[illegible\]/g, ' ')
    .replace(/[‘’“”"'`]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s+\-*/=<>^%.]/gu, ' ')
    .replace(/(?<!\d)\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(text: string): string[] {
  const n = normalizeText(text);
  return n === '' ? [] : n.split(' ');
}

/**
 * True when `quote` contains a run of at least three consecutive words of `line` (or the whole line when it
 * is two words long). Used to tell whether quoted evidence came from a particular recognised line.
 */
export function sharesPhrase(quote: string, line: string): boolean {
  const q = tokenize(quote);
  const l = tokenize(line);
  if (l.length < 2 || q.length === 0) return false;
  const k = Math.min(3, l.length);
  const hay = ` ${q.join(' ')} `;
  for (let i = 0; i + k <= l.length; i++) if (hay.includes(` ${l.slice(i, i + k).join(' ')} `)) return true;
  return false;
}

export function countIllegible(text: string): number {
  return (text.match(/\[illegible\]/gi) ?? []).length;
}

/** Levenshtein distance over arbitrary token arrays (two-row implementation). */
export function editDistance<T>(a: readonly T[], b: readonly T[]): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let curr = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min((prev[j] ?? 0) + 1, (curr[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length] ?? 0;
}

/** 1 − normalised word-level edit distance. Both empty → 1. */
export function wordSimilarity(a: string, b: string): number {
  const ta = tokenize(a);
  const tb = tokenize(b);
  const longest = Math.max(ta.length, tb.length);
  if (longest === 0) return 1;
  return 1 - editDistance(ta, tb) / longest;
}

function charSimilarity(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  if (longest === 0) return 1;
  return 1 - editDistance([...a], [...b]) / longest;
}

export interface QuoteMatch {
  verified: boolean;
  similarity: number;
}

/** Provisional threshold: a quote must match this closely to count as present in the answer. */
export const QUOTE_MATCH_THRESHOLD = 0.85;

/**
 * Check whether `quote` occurs in `answer`.
 * Exact (normalised) containment verifies immediately; otherwise the best
 * fuzzy match over a sliding window of similar length is used, which tolerates
 * small copying differences but not invented text.
 */
export function matchQuote(quote: string, answer: string): QuoteMatch {
  const q = normalizeText(quote);
  const a = normalizeText(answer);
  if (q.length === 0 || a.length === 0) return { verified: false, similarity: 0 };
  // A one-character quote ("B", a multiple-choice answer) counts only as a whole word of the answer:
  // as a substring it would match almost any answer.
  if (q.length < 2) {
    const found = a.split(' ').includes(q);
    return { verified: found, similarity: found ? 1 : 0 };
  }
  if (a.includes(q)) return { verified: true, similarity: 1 };

  const qTokens = q.split(' ');
  const aTokens = a.split(' ');
  let best = 0;
  const minLen = Math.max(1, Math.floor(qTokens.length * 0.8));
  const maxLen = Math.min(aTokens.length, Math.ceil(qTokens.length * 1.2));
  for (let len = minLen; len <= maxLen; len += 1) {
    for (let start = 0; start + len <= aTokens.length; start += 1) {
      const window = aTokens.slice(start, start + len).join(' ');
      // Cheap bound: very different lengths cannot reach the threshold.
      if (Math.abs(window.length - q.length) > q.length * 0.4) continue;
      const sim = charSimilarity(q, window);
      if (sim > best) best = sim;
      if (best === 1) break;
    }
  }
  const similarity = Math.round(best * 1000) / 1000;
  return { verified: similarity >= QUOTE_MATCH_THRESHOLD, similarity };
}
