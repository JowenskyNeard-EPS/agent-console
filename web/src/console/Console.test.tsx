import type { NewEvent, StoredEvent } from '@console/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunClient, StreamHandlers } from '../api/run-client.js';
import { failureCauseText } from '../state/run-copy.js';
import { storedEvent } from '../state/sample-events.js';
import { Console } from './Console.js';

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('Console', () => {
  it('runs duplicate_charge from idle through tool rows to an error', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('Choose a scenario and press Run.')).toBeInTheDocument();
    expect(screen.getByText('12 days ago')).toBeInTheDocument();

    await startRun(harness);
    act(() => {
      harness.emit(event(1, started('duplicate_charge')));
      harness.emit(event(2, modelCall()));
      harness.emit(event(3, token('I will look up charge ch_1042.')));
      harness.emit(event(4, lookupCall()));
      harness.emit(event(5, lookupResult()));
    });

    expect(screen.getByLabelText('Scenario')).toBeDisabled();
    expect(screen.getByText('Scenario locked while a run is active')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Looked up charge/ })).toBeInTheDocument();
    expect(screen.getByText('I will look up charge ch_1042.')).toBeInTheDocument();

    act(() => {
      harness.emit(event(6, refundCall()));
      harness.emit(
        event(7, {
          type: 'run_failed',
          errorCode: 'tool_not_available',
          message: 'hidden from the screen',
        }),
      );
    });

    const main = screen.getByRole('main');
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(within(main).getByText(failureCauseText('tool_not_available'))).toBeInTheDocument();
    expect(within(main).getByText('No refund was issued in this run.')).toBeInTheDocument();
    expect(screen.queryByText('hidden from the screen')).not.toBeInTheDocument();
  });

  it('stops a run and focuses Retry', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await startRun(harness);
    act(() => {
      harness.emit(event(1, started('duplicate_charge')));
    });
    expect(screen.getByRole('button', { name: 'Stop' })).toHaveFocus();

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    });

    expect(screen.getByText('Stopped')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toHaveFocus();
    expect(screen.getByText('No refund was issued in this run.')).toBeInTheDocument();
  });

  it('shows Run not found and returns to idle without starting', async () => {
    window.history.replaceState(null, '', '/?run=missing-run');
    expect(window.location.search).toContain('run=missing-run');
    const client: RunClient = {
      startRun: () => Promise.resolve({ ok: false, reason: 'failed' }),
      stopRun: () => Promise.resolve({ ok: false, reason: 'failed' }),
      streamRun: () => Promise.resolve({ status: 'not_found' }),
    };
    render(<Console client={client} />);
    expect(await screen.findByText('Run not found')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a scenario' }));
    expect(screen.queryByText('Run not found')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run' })).toBeEnabled();
    expect(window.location.search).toBe('');
  });

  it('announces state changes and not each token', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await startRun(harness);
    act(() => {
      harness.emit(event(1, started('duplicate_charge')));
      harness.emit(event(2, modelCall()));
      harness.emit(event(3, token('Hello')));
    });
    expect(liveText()).toBe('Agent is responding.');
    act(() => {
      harness.emit(event(4, token(' there')));
    });
    expect(liveText()).toBe('Agent is responding.');
    expect(liveText().includes('Hello')).toBe(false);
  });

  it('shows the mobile decision badge while another tab is open', async () => {
    stubNarrowScreen();
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await startRun(harness);
    act(() => {
      harness.emit(event(1, started('duplicate_charge')));
    });
    fireEvent.click(screen.getByRole('tab', { name: 'Trace' }));
    act(() => {
      harness.emit(event(2, approvalRequest()));
    });
    expect(screen.getByRole('button', { name: 'Needs your decision' })).toBeInTheDocument();
  });
});

type Harness = {
  client: RunClient;
  ready: Promise<void>;
  emit: (stored: StoredEvent) => void;
};

function createHarness(): Harness {
  let handlers: StreamHandlers | null = null;
  let resolveReady: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  const client: RunClient = {
    startRun: () => Promise.resolve({ ok: true, runId: 'run_test' }),
    stopRun: () => {
      handlers?.onEvent(event(99, { type: 'run_interrupted', reason: 'user_stop' }));
      return Promise.resolve({ ok: true, runId: 'run_test' });
    },
    streamRun: (request) => {
      handlers = request.handlers;
      resolveReady();
      return new Promise((resolve) => {
        request.signal.addEventListener('abort', () => {
          resolve({ status: 'aborted' });
        });
      });
    },
  };
  return {
    client,
    ready,
    emit(stored) {
      handlers?.onEvent(stored);
    },
  };
}

async function startRun(harness: Harness): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Run' }));
  await act(async () => {
    await Promise.resolve();
  });
  await harness.ready;
}

function liveText(): string {
  const region = document.querySelector('[aria-live="polite"]');
  return region?.textContent ?? '';
}

function stubNarrowScreen(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width'),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

function event(id: number, body: NewEvent): StoredEvent {
  return storedEvent(id, body);
}

function started(scenarioId: string): NewEvent {
  return { type: 'run_started', scenarioId, mode: 'demo', retryOf: null };
}

function modelCall(): NewEvent {
  return { type: 'model_call', callId: 'call_1', step: 1, providerName: 'scripted' };
}

function token(text: string): NewEvent {
  return { type: 'token_chunk', callId: 'call_1', text };
}

function lookupCall(): NewEvent {
  return {
    type: 'tool_call',
    callId: 'call_lookup',
    toolName: 'lookup_charge',
    arguments: { chargeId: 'ch_1042' },
  };
}

function lookupResult(): NewEvent {
  return {
    type: 'tool_result',
    callId: 'call_lookup',
    toolName: 'lookup_charge',
    ok: true,
    output: { chargeId: 'ch_1042' },
    errorMessage: null,
  };
}

function refundCall(): NewEvent {
  return {
    type: 'tool_call',
    callId: 'call_refund',
    toolName: 'issue_refund',
    arguments: { chargeId: 'ch_1042', amountCents: 4800 },
  };
}

function approvalRequest(): NewEvent {
  return {
    type: 'approval_requested',
    approvalId: 'approval_1',
    callId: 'call_3',
    chargeId: 'ch_1042',
    proposedAmountCents: 4800,
    maxAllowedAmountCents: 4800,
    policySummary: 'Within 60 days. Refund allowed up to $48.00.',
    agentReasoning: 'The customer was charged twice.',
  };
}
