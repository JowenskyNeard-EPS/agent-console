import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { reduceRun } from '../state/run-state.js';
import { storedEvent } from '../state/sample-events.js';
import { DeveloperPanel } from './DeveloperPanel.js';

describe('DeveloperPanel', () => {
  it('shows the state readout and the state map, and no transition table', () => {
    render(<DeveloperPanel view={reduceRun([])} />);

    expect(screen.getByLabelText('State map')).toBeInTheDocument();
    expect(screen.getByText('Current state')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Transition table/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Transition table' })).not.toBeInTheDocument();
    const currentNode = screen.getByLabelText('State map').querySelector('[aria-current="true"]');
    expect(currentNode).not.toBeNull();
    expect(currentNode).toHaveTextContent('idle');
    expect(currentNode).toHaveTextContent('Current');
  });

  it('names the state map group and each moves list', () => {
    render(<DeveloperPanel view={reduceRun([])} />);

    expect(screen.getByRole('group', { name: 'State map' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Moves from thinking' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Moves from any running state' })).toBeInTheDocument();
  });

  it('marks the current node and highlights the last applied transition', () => {
    const view = reduceRun([
      storedEvent(1, {
        type: 'run_started',
        scenarioId: 'duplicate_charge',
        mode: 'demo',
        retryOf: null,
      }),
    ]);
    render(<DeveloperPanel view={view} />);

    const currentNode = screen.getByLabelText('State map').querySelector('[aria-current="true"]');
    expect(currentNode).not.toBeNull();
    expect(currentNode).toHaveTextContent('thinking');
    expect(currentNode).toHaveTextContent('Current');
    expect(screen.getByText('run_started').closest('li')?.className).toContain('is-highlighted');
    expect(screen.getByText('From any running state')).toBeInTheDocument();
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
    const { container } = render(<DeveloperPanel view={view} />);

    expect(view.lastTransition?.kind).toBe('ignored');
    expect(container.querySelectorAll('.is-highlighted')).toHaveLength(0);
  });
});
