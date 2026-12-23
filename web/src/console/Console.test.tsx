import type { ApprovalDecisionRequest, NewEvent, StoredEvent } from '@console/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DecideApprovalResult, RunClient, StreamHandlers } from '../api/run-client.js';
import { failureCauseText } from '../state/failure-copy.js';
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
    expect(screen.getByText('$48.00')).toBeInTheDocument();
    expect(screen.getByText('charge, 12 days ago')).toBeInTheDocument();
    expect(screen.getByText('Charge ID: ch_1042')).toBeInTheDocument();
    expect(screen.queryByText('Each scenario is a scripted case.')).not.toBeInTheDocument();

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

  it('says a live run is already in progress when the server answers live_busy', async () => {
    const client: RunClient = {
      startRun: () => Promise.resolve({ ok: false, reason: 'live_busy' }),
      stopRun: () => Promise.resolve({ ok: false, reason: 'failed' }),
      decideApproval: () => Promise.resolve({ ok: false, reason: 'failed' }),
      streamRun: () => Promise.resolve({ status: 'finished' }),
    };
    render(<Console client={client} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(
      await screen.findByText('A live run is already in progress. Try again when it finishes.'),
    ).toBeInTheDocument();
  });

  it('shows the wait from a rate_limited answer next to Run, with no retry', async () => {
    const startRunMock = vi.fn<RunClient['startRun']>(() =>
      Promise.resolve({ ok: false, reason: 'rate_limited', retryAfterSeconds: 37 }),
    );
    const client: RunClient = {
      startRun: startRunMock,
      stopRun: () => Promise.resolve({ ok: false, reason: 'failed' }),
      decideApproval: () => Promise.resolve({ ok: false, reason: 'failed' }),
      streamRun: () => Promise.resolve({ status: 'finished' }),
    };
    render(<Console client={client} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    const notice = await screen.findByText('Too many runs. Try again in 37 seconds.');
    expect(screen.getByRole('main')).toContainElement(notice);
    expect(screen.getByRole('button', { name: 'Run' })).toBeEnabled();
    expect(startRunMock).toHaveBeenCalledTimes(1);
  });

  it('says one second, not one seconds, for a one-second wait', async () => {
    const client: RunClient = {
      startRun: () => Promise.resolve({ ok: false, reason: 'rate_limited', retryAfterSeconds: 1 }),
      stopRun: () => Promise.resolve({ ok: false, reason: 'failed' }),
      decideApproval: () => Promise.resolve({ ok: false, reason: 'failed' }),
      streamRun: () => Promise.resolve({ status: 'finished' }),
    };
    render(<Console client={client} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(await screen.findByText('Too many runs. Try again in 1 second.')).toBeInTheDocument();
  });

  it('says the visitor already has a run when the server answers visitor_busy', async () => {
    const client: RunClient = {
      startRun: () => Promise.resolve({ ok: false, reason: 'visitor_busy' }),
      stopRun: () => Promise.resolve({ ok: false, reason: 'failed' }),
      decideApproval: () => Promise.resolve({ ok: false, reason: 'failed' }),
      streamRun: () => Promise.resolve({ status: 'finished' }),
    };
    render(<Console client={client} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(
      await screen.findByText(
        'You already have a run in progress. Stop it or wait for it to finish.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run' })).toBeEnabled();
  });

  it('says the demo is busy when the server answers demo_busy', async () => {
    const client: RunClient = {
      startRun: () => Promise.resolve({ ok: false, reason: 'busy' }),
      stopRun: () => Promise.resolve({ ok: false, reason: 'failed' }),
      decideApproval: () => Promise.resolve({ ok: false, reason: 'failed' }),
      streamRun: () => Promise.resolve({ status: 'finished' }),
    };
    render(<Console client={client} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(await screen.findByText('The demo is busy. Try again shortly.')).toBeInTheDocument();
  });

  it('shows Run not found and returns to idle without starting', async () => {
    window.history.replaceState(null, '', '/?run=missing-run');
    expect(window.location.search).toContain('run=missing-run');
    const client: RunClient = {
      startRun: () => Promise.resolve({ ok: false, reason: 'failed' }),
      stopRun: () => Promise.resolve({ ok: false, reason: 'failed' }),
      decideApproval: () => Promise.resolve({ ok: false, reason: 'failed' }),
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
    const badge = screen.getByRole('button', { name: 'Needs your decision' });
    expect(badge).toHaveFocus();

    fireEvent.click(badge);

    expect(screen.getByRole('heading', { name: 'Approve refund?' })).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Needs your decision' })).not.toBeInTheDocument();
  });
});

describe('Approval card', () => {
  it('approves the proposed amount once and collapses to a summary', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, approvalRequest());
    expect(screen.getByRole('heading', { name: 'Approve refund?' })).toHaveFocus();
    expect(screen.getByText('$48.00, 12 days ago, ID ch_1042')).toBeInTheDocument();
    expect(screen.getByText("Agent's reasoning (not verified)")).toBeInTheDocument();

    const approve = screen.getByRole('button', { name: 'Approve $48.00' });
    fireEvent.click(approve);
    fireEvent.click(approve);

    expect(harness.decisions).toEqual([{ approvalId: 'approval_1', decision: 'approved' }]);
    expect(approve).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Edit amount' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeDisabled();

    await settleDecision(harness, { ok: true });
    expect(screen.getByRole('button', { name: 'Approve $48.00' })).toBeDisabled();
    act(() => {
      harness.emit(event(4, approvedDecision(4800)));
    });

    expect(screen.queryByRole('heading', { name: 'Approve refund?' })).not.toBeInTheDocument();
    expect(screen.getByText('You approved a $48.00 refund.')).toHaveFocus();
    expect(screen.getByText('Thinking')).toBeInTheDocument();

    act(() => {
      harness.emit(event(5, refundResult()));
      harness.emit(event(6, completed('refund_issued')));
    });
    expect(screen.getByText('You approved a $48.00 refund.')).toBeInTheDocument();
    expect(
      screen.getByText('Refund of $48.00 issued (mock). No real money moved.'),
    ).toBeInTheDocument();
  });

  it('sends one decision when Approve is pressed twice before the next render', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, approvalRequest());

    const approve = screen.getByRole('button', { name: 'Approve $48.00' });
    act(() => {
      approve.click();
      approve.click();
    });

    expect(harness.decisions).toEqual([{ approvalId: 'approval_1', decision: 'approved' }]);
  });

  // Over the limit, Approve is disabled, so a refusal of the proposed amount is reached with a
  // proposal inside the maximum. The server still decides.
  it('keeps the card open with an inline error when the server refuses the amount', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, approvalRequest());

    fireEvent.click(screen.getByRole('button', { name: 'Approve $48.00' }));
    await settleDecision(harness, { ok: false, reason: 'amount_not_allowed' });

    const error = screen.getByText('Not allowed: the amount must be between $0.01 and $48.00.');
    expect(error).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'Approve refund?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve $48.00' })).toBeEnabled();
    expect(screen.getByText('Needs your decision')).toBeInTheDocument();
  });

  it('edits the amount within the field and sends only the edited cents', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, overLimitRequest());

    const editButton = screen.getByRole('button', { name: 'Edit amount' });
    fireEvent.click(editButton);
    expect(editButton).toHaveAttribute('aria-expanded', 'true');
    const field = screen.getByLabelText('Refund amount in dollars');
    expect(field).toHaveFocus();
    expect(field).toHaveValue('30.00');
    expect(field).toHaveAttribute('type', 'text');
    expect(field).toHaveAttribute('inputMode', 'decimal');
    expect(screen.getByText('Maximum allowed: $30.00')).toBeInTheDocument();

    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.queryByLabelText('Refund amount in dollars')).not.toBeInTheDocument();
    expect(editButton).toHaveFocus();

    fireEvent.click(editButton);
    fireEvent.change(screen.getByLabelText('Refund amount in dollars'), {
      target: { value: '30' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Approve edited amount' }));
    expect(harness.decisions).toEqual([
      { approvalId: 'approval_1', decision: 'approved', amountCents: 3000 },
    ]);

    await settleDecision(harness, { ok: true });
    act(() => {
      harness.emit(event(4, editedDecision()));
    });
    expect(
      screen.getByText('You changed the refund from $48.00 to $30.00 and approved it.'),
    ).toHaveFocus();
  });

  it('leaves focus in the field while typing after a refused amount', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, overLimitRequest());

    fireEvent.click(screen.getByRole('button', { name: 'Edit amount' }));
    const field = screen.getByLabelText('Refund amount in dollars');
    fireEvent.change(field, { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve edited amount' }));
    await settleDecision(harness, { ok: false, reason: 'amount_not_allowed' });
    expect(
      screen.getByText('Not allowed: the amount must be between $0.01 and $30.00.'),
    ).toHaveFocus();

    act(() => {
      field.focus();
    });
    fireEvent.change(field, { target: { value: '3' } });
    fireEvent.change(field, { target: { value: '30' } });
    expect(field).toHaveFocus();
    expect(field).toHaveValue('30');

    act(() => {
      harness.emit(event(4, guardFlagged()));
    });
    expect(field).toHaveFocus();
  });

  it('ignores typing that is not dollars and cents', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, overLimitRequest());

    fireEvent.click(screen.getByRole('button', { name: 'Edit amount' }));
    const field = screen.getByLabelText('Refund amount in dollars');
    fireEvent.change(field, { target: { value: '12.3' } });
    fireEvent.change(field, { target: { value: '12.345' } });
    expect(field).toHaveValue('12.3');
    fireEvent.change(field, { target: { value: '12.3e' } });
    fireEvent.change(field, { target: { value: '123456789012' } });
    expect(field).toHaveValue('12.3');
    expect(field).toHaveAttribute('maxLength', '10');
  });

  it('blocks pasting or dropping into the amount field', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, overLimitRequest());

    fireEvent.click(screen.getByRole('button', { name: 'Edit amount' }));
    const field = screen.getByLabelText('Refund amount in dollars');
    expect(fireEvent.paste(field)).toBe(false);
    expect(fireEvent.drop(field)).toBe(false);
    expect(field).toHaveValue('30.00');
  });

  it('sends a leading or trailing point as a whole amount', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, overLimitRequest());

    fireEvent.click(screen.getByRole('button', { name: 'Edit amount' }));
    fireEvent.change(screen.getByLabelText('Refund amount in dollars'), {
      target: { value: '.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Approve edited amount' }));

    expect(harness.decisions).toEqual([
      { approvalId: 'approval_1', decision: 'approved', amountCents: 50 },
    ]);
  });

  it('closes Edit amount and Reject on a second press', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, approvalRequest());

    const editButton = screen.getByRole('button', { name: 'Edit amount' });
    fireEvent.click(editButton);
    fireEvent.click(editButton);
    expect(editButton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Refund amount in dollars')).not.toBeInTheDocument();
    expect(editButton).toHaveFocus();

    const rejectButton = screen.getByRole('button', { name: 'Reject' });
    fireEvent.click(rejectButton);
    fireEvent.click(rejectButton);
    expect(rejectButton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Reason (optional)')).not.toBeInTheDocument();
    expect(rejectButton).toHaveFocus();
  });

  it('keeps the buttons disabled once the approval is no longer open', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, approvalRequest());

    fireEvent.click(screen.getByRole('button', { name: 'Approve $48.00' }));
    await settleDecision(harness, { ok: false, reason: 'not_pending' });

    expect(screen.getByText('Not allowed: this approval is no longer open.')).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Approve $48.00' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Edit amount' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeEnabled();
  });

  it('does not send an empty edited amount', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, overLimitRequest());

    fireEvent.click(screen.getByRole('button', { name: 'Edit amount' }));
    fireEvent.change(screen.getByLabelText('Refund amount in dollars'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Approve edited amount' }));

    expect(harness.decisions).toEqual([]);
    expect(
      screen.getByText('Not allowed: enter an amount in dollars and cents, like 30.00.'),
    ).toHaveFocus();
  });

  it('rejects with an optional reason and returns focus on Cancel', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, approvalRequest());

    const rejectButton = screen.getByRole('button', { name: 'Reject' });
    fireEvent.click(rejectButton);
    expect(screen.getByLabelText('Reason (optional)')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(rejectButton).toHaveFocus();

    fireEvent.click(rejectButton);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reject' }));
    expect(harness.decisions).toEqual([
      { approvalId: 'approval_1', decision: 'rejected', rejectionReason: null },
    ]);

    await settleDecision(harness, { ok: true });
    act(() => {
      harness.emit(event(4, rejectedDecision()));
      harness.emit(event(5, completed('rejected_by_human')));
    });
    expect(screen.getByText('You rejected the refund. Reason: none given.')).toBeInTheDocument();
    expect(screen.getByText('You rejected the refund. No refund was issued.')).toHaveFocus();
  });

  it('sends a trimmed rejection reason', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, approvalRequest());

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const reasonField = screen.getByLabelText('Reason (optional)');
    expect(reasonField).toHaveAttribute('maxLength', '200');
    fireEvent.change(reasonField, { target: { value: '  Separate order.  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reject' }));

    expect(harness.decisions).toEqual([
      { approvalId: 'approval_1', decision: 'rejected', rejectionReason: 'Separate order.' },
    ]);
  });

  it('voids a pending approval on Stop', async () => {
    const harness = createHarness();
    render(<Console client={harness.client} />);
    await reachApproval(harness, approvalRequest());

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    });

    expect(screen.queryByRole('heading', { name: 'Approve refund?' })).not.toBeInTheDocument();
    expect(screen.getByText('Approval cancelled.')).toBeInTheDocument();
    expect(screen.getByText('No refund was issued in this run.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toHaveFocus();
  });
});

type Harness = {
  client: RunClient;
  ready: Promise<void>;
  emit: (stored: StoredEvent) => void;
  decisions: ApprovalDecisionRequest[];
  resolveDecision: (result: DecideApprovalResult) => void;
};

function createHarness(): Harness {
  let handlers: StreamHandlers | null = null;
  let resolveReady: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  const decisions: ApprovalDecisionRequest[] = [];
  let resolveDecision: (result: DecideApprovalResult) => void = () => undefined;
  const client: RunClient = {
    startRun: () => Promise.resolve({ ok: true, runId: 'run_test' }),
    stopRun: () => {
      handlers?.onEvent(event(99, { type: 'run_interrupted', reason: 'user_stop' }));
      return Promise.resolve({ ok: true, runId: 'run_test' });
    },
    decideApproval: (_runId, decision) => {
      decisions.push(decision);
      return new Promise((resolve) => {
        resolveDecision = resolve;
      });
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
    decisions,
    resolveDecision(result) {
      resolveDecision(result);
    },
  };
}

async function reachApproval(harness: Harness, request: NewEvent): Promise<void> {
  await startRun(harness);
  act(() => {
    harness.emit(event(1, started('duplicate_charge')));
    harness.emit(event(2, refundCall()));
    harness.emit(event(3, request));
  });
}

async function settleDecision(harness: Harness, result: DecideApprovalResult): Promise<void> {
  await act(async () => {
    harness.resolveDecision(result);
    await Promise.resolve();
  });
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

function overLimitRequest(): NewEvent {
  return {
    type: 'approval_requested',
    approvalId: 'approval_1',
    callId: 'call_3',
    chargeId: 'ch_1042',
    proposedAmountCents: 4800,
    maxAllowedAmountCents: 3000,
    policySummary: 'Within 60 days. Refund allowed up to $30.00.',
    agentReasoning: 'The customer wants a full refund.',
  };
}

function approvedDecision(finalAmountCents: number): NewEvent {
  return {
    type: 'approval_decided',
    approvalId: 'approval_1',
    decision: 'approved',
    edited: false,
    originalAmountCents: finalAmountCents,
    finalAmountCents,
    rejectionReason: null,
  };
}

function editedDecision(): NewEvent {
  return {
    type: 'approval_decided',
    approvalId: 'approval_1',
    decision: 'approved',
    edited: true,
    originalAmountCents: 4800,
    finalAmountCents: 3000,
    rejectionReason: null,
  };
}

function rejectedDecision(): NewEvent {
  return {
    type: 'approval_decided',
    approvalId: 'approval_1',
    decision: 'rejected',
    edited: false,
    originalAmountCents: 4800,
    finalAmountCents: null,
    rejectionReason: null,
  };
}

function refundResult(): NewEvent {
  return {
    type: 'tool_result',
    callId: 'call_refund',
    toolName: 'issue_refund',
    ok: true,
    output: { refundId: 're_1', amountCents: 4800 },
    errorMessage: null,
  };
}

function completed(outcome: 'refund_issued' | 'rejected_by_human'): NewEvent {
  return { type: 'run_completed', outcome, summary: 'Finished.' };
}

function guardFlagged(): NewEvent {
  return {
    type: 'guard_flagged',
    callId: null,
    guardName: 'injection_suspected',
    detail: 'A note tried to change the task.',
  };
}
