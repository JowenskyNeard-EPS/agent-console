import type { NewEvent } from '@console/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { storedEvent } from '../state/sample-events.js';
import { buildTraceRows } from '../state/trace-rows.js';
import { TracePanel } from './TracePanel.js';

const ATTENTION_CASES: Array<{ name: string; body: NewEvent; summary: string }> = [
  {
    name: 'a failed tool result',
    body: {
      type: 'tool_result',
      callId: 'call_1',
      toolName: 'lookup_charge',
      ok: false,
      output: null,
      errorMessage: 'Timeout',
    },
    summary: 'Looked up charge failed: Timeout',
  },
  {
    name: 'a guard flag',
    body: {
      type: 'guard_flagged',
      callId: 'call_1',
      guardName: 'injection_suspected',
      detail: 'Matched: ignore',
    },
    summary: 'Instruction ignored: text in a tool result tried to change the task',
  },
  {
    name: 'a failed run',
    body: { type: 'run_failed', errorCode: 'provider_error', message: 'Internal' },
    summary: 'Run failed: provider_error',
  },
  {
    name: 'a stopped run',
    body: { type: 'run_interrupted', reason: 'user_stop' },
    summary: 'Run stopped',
  },
];

describe('TracePanel', () => {
  it.each(ATTENTION_CASES)('shows an icon and text marker on $name', ({ body, summary }) => {
    render(<TracePanel rows={buildTraceRows([storedEvent(1, body)], [])} />);
    const row = screen.getByRole('listitem');
    const marker = within(row).getByText('Needs attention:');
    expect(marker.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    const buttonText = within(row).getByRole('button').textContent;
    expect(buttonText).toContain(`Needs attention: ${summary}`);
  });

  it('keeps the trace an ordered list with an explicit list role', () => {
    render(<TracePanel rows={buildTraceRows([], [3])} />);
    const list = screen.getByRole('list');
    expect(list.tagName).toBe('OL');
    expect(list).toHaveAttribute('role', 'list');
  });

  it('shows no marker on a row that does not need attention', () => {
    const rows = buildTraceRows(
      [storedEvent(1, { type: 'run_completed', outcome: 'no_action', summary: 'Done.' })],
      [],
    );
    render(<TracePanel rows={rows} />);
    expect(screen.queryByText('Needs attention:')).not.toBeInTheDocument();
  });

  it('reads id, time, type and summary, naming the step once on a model call row', () => {
    const rows = buildTraceRows(
      [
        storedEvent(
          1,
          { type: 'run_started', scenarioId: 'tool_error', mode: 'live', retryOf: null },
          '2026-12-14T12:00:00.000Z',
        ),
        storedEvent(
          2,
          { type: 'model_call', callId: 'call_1', step: 1, providerName: 'scripted' },
          '2026-12-14T12:00:00.400Z',
        ),
      ],
      [],
    );
    render(<TracePanel rows={rows} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveAccessibleName(
      '1 12:00:00 +0.0s run_started Started Tool error, Live run',
    );
    expect(buttons[1]).toHaveAccessibleName('2 12:00:00 +0.4s model_call Model call 1');
  });

  it('labels the step on rows indented under a model call', () => {
    const rows = buildTraceRows(
      [
        storedEvent(1, { type: 'model_call', callId: 'call_1', step: 2, providerName: 'scripted' }),
        storedEvent(2, {
          type: 'tool_call',
          callId: 'call_2',
          toolName: 'lookup_charge',
          arguments: { chargeId: 'ch_1042' },
        }),
      ],
      [],
    );
    render(<TracePanel rows={rows} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]?.textContent).not.toContain('Step 2');
    expect(buttons[1]?.textContent).toContain('Step 2');
  });

  it('renders agent text as text, never as HTML', () => {
    const rows = buildTraceRows(
      [storedEvent(1, { type: 'token_chunk', callId: 'call_1', text: '<img src=x>Hi' })],
      [],
    );
    const { container } = render(<TracePanel rows={rows} />);
    expect(screen.getByText('Agent text: <img src=x>Hi')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button'));
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows an unreadable row with no payload', () => {
    render(<TracePanel rows={buildTraceRows([], [7])} />);
    const button = screen.getByRole('button', { name: 'Unreadable event #7 (kept, not shown)' });
    fireEvent.click(button);
    expect(screen.getByText('Details are not sent to the browser.')).toBeInTheDocument();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });
});
