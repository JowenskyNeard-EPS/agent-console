import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { reduceRun, TRANSITION_TABLE } from '../state/run-state.js';
import { storedEvent } from '../state/sample-events.js';
import { TransitionsPanel } from './TransitionsPanel.js';

describe('TransitionsPanel', () => {
  it('shows the heading and every row of the table, open', () => {
    render(<TransitionsPanel highlight={null} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Transition table' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Transition table' });
    // One header row plus one row per transition.
    expect(within(table).getAllByRole('row')).toHaveLength(TRANSITION_TABLE.length + 1);
  });

  it('makes the scroll area focusable with an accessible name', () => {
    render(<TransitionsPanel highlight={null} />);

    const scrollArea = screen.getByRole('region', { name: 'Transition table scroll area' });
    expect(scrollArea).toHaveAttribute('tabindex', '0');
  });

  it('highlights the last applied transition', () => {
    const view = reduceRun([
      storedEvent(1, {
        type: 'run_started',
        scenarioId: 'duplicate_charge',
        mode: 'demo',
        retryOf: null,
      }),
    ]);
    const { container } = render(<TransitionsPanel highlight={view.lastTransition} />);

    const highlighted = container.querySelectorAll('tr.is-highlighted');
    expect(highlighted).toHaveLength(1);
    expect(highlighted[0]).toHaveTextContent('idle');
    expect(highlighted[0]).toHaveTextContent('run_started');
    expect(highlighted[0]).toHaveTextContent('thinking');
  });

  it('highlights nothing when the last input was ignored', () => {
    const view = reduceRun([
      storedEvent(1, {
        type: 'run_started',
        scenarioId: 'duplicate_charge',
        mode: 'demo',
        retryOf: null,
      }),
      storedEvent(2, { type: 'run_completed', outcome: 'no_action', summary: 'No action taken.' }),
      storedEvent(3, { type: 'token_chunk', callId: 'call_1', text: 'Hello' }),
    ]);
    const { container } = render(<TransitionsPanel highlight={view.lastTransition} />);

    expect(view.lastTransition?.kind).toBe('ignored');
    expect(container.querySelectorAll('.is-highlighted')).toHaveLength(0);
  });
});
