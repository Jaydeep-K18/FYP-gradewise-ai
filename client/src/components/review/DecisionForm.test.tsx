import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { CRITERION_A, CRITERION_B, makeEvaluation } from '@/test/fixtures';
import { buildDecision, initialDecisionState } from '@/lib/decision';
import type { DecisionErrors, DecisionMode } from '@/lib/decision';
import { DecisionForm } from './DecisionForm';

const ev = makeEvaluation();

function Harness({ mode, onSend }: { mode: DecisionMode; onSend: (v: unknown) => void }) {
  const [state, setState] = useState(initialDecisionState(ev, mode));
  const [errors, setErrors] = useState<DecisionErrors>({ criteria: {} });
  return (
    <DecisionForm
      evaluation={ev}
      question={undefined}
      state={state}
      errors={errors}
      submitting={false}
      onChange={setState}
      onSubmit={() => {
        const built = buildDecision(ev, state);
        if (built.ok) onSend(built.input);
        else setErrors(built.errors);
      }}
      onCancel={() => undefined}
    />
  );
}

describe('DecisionForm', () => {
  it('shows a live final mark that is the sum of the criterion inputs', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Harness mode="edit" onSend={onSend} />);
    expect(screen.getByText('Final mark: 4 / 5')).toBeInTheDocument();

    const second = screen.getByLabelText('Marks for criterion 2');
    await user.clear(second);
    await user.type(second, '3');
    expect(screen.getByText('Final mark: 5 / 5')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save edited marks' }));
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'edit',
        finalMarks: 5,
        criteriaMarks: [
          { criterionId: CRITERION_A, marks: 2 },
          { criterionId: CRITERION_B, marks: 3 },
        ],
      }),
    );
  });

  it('blocks a criterion mark above its maximum with an inline error', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Harness mode="edit" onSend={onSend} />);
    const first = screen.getByLabelText('Marks for criterion 1');
    await user.clear(first);
    await user.type(first, '3');
    await user.click(screen.getByRole('button', { name: 'Save edited marks' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Cannot be more than 2');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('requires marks before a rejection can be sent', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Harness mode="reject" onSend={onSend} />);
    await user.click(screen.getByRole('button', { name: 'Reject and record marks' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the marks');
    expect(onSend).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Final marks'), '1.5');
    await user.click(screen.getByRole('button', { name: 'Reject and record marks' }));
    expect(onSend).toHaveBeenCalledWith(expect.objectContaining({ action: 'reject', finalMarks: 1.5 }));
  });
});
