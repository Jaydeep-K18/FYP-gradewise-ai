import { describe, expect, it } from 'vitest';
import { formatBytes, formatDuration, formatMarks, formatMarksOf, formatPercent, formatShare, pluralize, timeAgo } from './format';

describe('marks formatting', () => {
  it('drops trailing zeros and keeps half marks', () => {
    expect(formatMarks(3)).toBe('3');
    expect(formatMarks(3.5)).toBe('3.5');
    expect(formatMarks(0)).toBe('0');
    expect(formatMarks(2.3000000000000003)).toBe('2.3');
  });

  it('shows a dash for missing marks, never zero', () => {
    expect(formatMarks(null)).toBe('—');
    expect(formatMarks(undefined)).toBe('—');
    expect(formatMarksOf(null, 5)).toBe('— / 5');
    expect(formatMarksOf(4.5, 5)).toBe('4.5 / 5');
  });

  it('formats shares and percentages', () => {
    expect(formatShare(0.756)).toBe('76%');
    expect(formatShare(0.756, 1)).toBe('75.6%');
    expect(formatShare(null)).toBe('—');
    expect(formatPercent(82.5)).toBe('82.5%');
    expect(formatPercent(80)).toBe('80%');
  });
});

describe('other helpers', () => {
  it('pluralizes', () => {
    expect(pluralize(1, 'paper')).toBe('1 paper');
    expect(pluralize(3, 'paper')).toBe('3 papers');
  });

  it('formats sizes and durations', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 MB');
    expect(formatDuration(42)).toBe('42 s');
    expect(formatDuration(95)).toBe('1 min 35 s');
    expect(formatDuration(null)).toBe('—');
  });

  it('describes elapsed time', () => {
    const now = Date.parse('2026-06-01T12:00:00Z');
    expect(timeAgo('2026-06-01T11:59:50Z', now)).toBe('just now');
    expect(timeAgo('2026-06-01T11:30:00Z', now)).toBe('30 min ago');
    expect(timeAgo('2026-06-01T09:00:00Z', now)).toBe('3 h ago');
  });
});
