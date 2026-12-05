import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExtractedAnswer } from '@gradewise/shared';
import { makeEvaluation } from '@/test/fixtures';
import { AnswerTextEditor } from './AnswerTextEditor';

const ev = makeEvaluation();
const answer = (over: Partial<ExtractedAnswer> = {}): ExtractedAnswer => ({
  questionId: ev.questionId,
  found: true,
  text: 'Plants make fod from sunlite.',
  pages: [1],
  regions: [],
  legibility: 'clear',
  labelMatch: 'explicit',
  illegibleSpans: 0,
  notes: '',
  readAgreement: null,
  secondReadText: null,
  ...over,
});

function wrap(ui: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

afterEach(() => vi.unstubAllGlobals());

describe('AnswerTextEditor', () => {
  it('is not offered once the question has a decision', () => {
    wrap(<AnswerTextEditor evaluation={makeEvaluation({ decision: { ...ev.decision, status: 'approved', finalMarks: 4 } })} answer={answer()} />);
    expect(screen.queryByRole('button', { name: /correct the text/i })).not.toBeInTheDocument();
  });

  it('asks for text when an answer was not located, and refuses a blank answer without calling the server', async () => {
    const user = userEvent.setup();
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    wrap(<AnswerTextEditor evaluation={ev} answer={answer({ found: false, text: '' })} />);
    await user.click(screen.getByRole('button', { name: 'Type the answer in' }));
    const box = screen.getByLabelText("Type the student's answer as written");
    expect(box).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Save and re-grade' }));
    expect(screen.getByText(/record 0 marks with Edit marks instead/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("starts from the recogniser's reading and sends the corrected text for re-grading", async () => {
    const user = userEvent.setup();
    const updated = makeEvaluation({ ai: { ...ev.ai, suggestedMarks: 5 } });
    const fetch = vi.fn(async () => new Response(JSON.stringify({ evaluation: updated, submission: { id: ev.submissionId } }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    wrap(<AnswerTextEditor evaluation={ev} answer={answer()} />);

    await user.click(screen.getByRole('button', { name: 'Correct the text' }));
    const box = screen.getByLabelText("Correct the student's answer");
    expect(box).toHaveValue('Plants make fod from sunlite.');
    await user.clear(box);
    await user.type(box, 'Plants make food from sunlight.');
    await user.click(screen.getByRole('button', { name: 'Save and re-grade' }));

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(`/evaluations/${ev.id}/answer-text`);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(String(init.body))).toEqual({ text: 'Plants make food from sunlight.' });
    // The editor closes after saving.
    await waitFor(() => expect(screen.queryByLabelText("Correct the student's answer")).not.toBeInTheDocument());
  });
});
