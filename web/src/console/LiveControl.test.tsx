import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LiveClient, LiveStatusResult, OpenLiveResult } from '../api/live-client.js';
import type { RunClient } from '../api/run-client.js';
import { storedEvent } from '../state/sample-events.js';
import { Console } from './Console.js';
import { formatTimeLeft } from './live-copy.js';
import { LiveControl } from './LiveControl.js';
import { useLiveSession } from './useLiveSession.js';

afterEach(() => {
  vi.useRealTimers();
});

const CLOSED: LiveStatusResult = { ok: true, status: { status: 'closed' } };

function createLiveClient(options: {
  initial?: LiveStatusResult;
  openResults?: OpenLiveResult[];
  closeResult?: LiveStatusResult;
}): LiveClient & { passcodes: string[] } {
  const passcodes: string[] = [];
  const openResults = [...(options.openResults ?? [])];
  return {
    passcodes,
    readStatus: () => Promise.resolve(options.initial ?? CLOSED),
    open: (passcode) => {
      passcodes.push(passcode);
      return Promise.resolve(openResults.shift() ?? { ok: false, reason: 'failed' });
    },
    close: () => Promise.resolve(options.closeResult ?? CLOSED),
  };
}

function LiveHarness({ client }: { client: LiveClient }): ReactElement {
  const live = useLiveSession(client);
  return <LiveControl live={live} />;
}

async function openLiveDisclosure(): Promise<void> {
  const summary = await screen.findByRole('button', { name: 'Live model (needs passcode)' });
  if (summary.getAttribute('aria-expanded') === 'false') {
    fireEvent.click(summary);
  }
}

async function enterPasscode(passcode: string): Promise<void> {
  await openLiveDisclosure();
  fireEvent.change(screen.getByLabelText('Live passcode'), { target: { value: passcode } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Open live model' }));
    await Promise.resolve();
  });
}

describe('Live model control', () => {
  it('starts closed with a passcode field and no way to submit an empty passcode', async () => {
    render(<LiveHarness client={createLiveClient({})} />);

    expect(
      await screen.findByRole('button', { name: 'Live model (needs passcode)' }),
    ).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Live model: closed.')).not.toBeInTheDocument();
    await openLiveDisclosure();
    expect(screen.getByText('Live model: closed.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Live model' })).toBeInTheDocument();
    expect(screen.getByLabelText('Live passcode')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Open live model' })).toBeDisabled();
  });

  it('says a wrong passcode is not right, clears the field and focuses the error', async () => {
    const client = createLiveClient({ openResults: [{ ok: false, reason: 'passcode_incorrect' }] });
    render(<LiveHarness client={client} />);
    await enterPasscode('a wrong guess');

    const error = await screen.findByText('Not allowed: that passcode is not right.');
    expect(error).toHaveFocus();
    expect(screen.getByLabelText('Live passcode')).toHaveValue('');
    expect(screen.getByLabelText('Live passcode')).toHaveAttribute('aria-invalid', 'true');
    expect(client.passcodes).toEqual(['a wrong guess']);
  });

  it('shows the server wait after too many tries', async () => {
    const client = createLiveClient({
      openResults: [{ ok: false, reason: 'rate_limited', retryAfterSeconds: 42 }],
    });
    render(<LiveHarness client={client} />);
    await enterPasscode('another guess');

    expect(await screen.findByText('Too many tries. Try again in 42 seconds.')).toHaveFocus();
  });

  it('opens with time left, focuses the status, and closes again', async () => {
    const client = createLiveClient({
      openResults: [{ ok: true, status: { status: 'open', closesInSeconds: 900 } }],
    });
    render(<LiveHarness client={client} />);
    await enterPasscode('the right passcode');

    const openStatus = await screen.findByText(
      'Live model: open in this browser. Closes in 15m 00s.',
    );
    expect(openStatus).toHaveFocus();
    expect(screen.queryByLabelText('Live passcode')).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Close live model' }));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByText('Live model: closed.')).toHaveFocus();
    });
    expect(screen.getByRole('button', { name: 'Live model (needs passcode)' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('shows an open session the server reports on load', async () => {
    const client = createLiveClient({
      initial: { ok: true, status: { status: 'open', closesInSeconds: 600 } },
    });
    render(<LiveHarness client={client} />);

    expect(
      await screen.findByText('Live model: open in this browser. Closes in 10m 00s.'),
    ).toBeInTheDocument();
  });

  it('counts down and shows closed when the window ends', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const client = createLiveClient({
      initial: { ok: true, status: { status: 'open', closesInSeconds: 2 } },
    });
    render(<LiveHarness client={client} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText('Live model: open in this browser. Closes in 2s.')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('Live model: open in this browser. Closes in 1s.')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(
      screen.getByText('Live model: closed on its own. Runs you start now use the scripted agent.'),
    ).toBeInTheDocument();
  });

  it('says live closed on its own and keeps focus when Close leaves the page', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const client = createLiveClient({
      initial: { ok: true, status: { status: 'open', closesInSeconds: 2 } },
    });
    render(<LiveHarness client={client} />);
    await act(async () => {
      await Promise.resolve();
    });
    screen.getByRole('button', { name: 'Close live model' }).focus();

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    const status = screen.getByText(
      'Live model: closed on its own. Runs you start now use the scripted agent.',
    );
    expect(status).toHaveFocus();
  });

  it('asks the server again when the tab comes back, and shows closed if it closed', async () => {
    const statuses: LiveStatusResult[] = [
      { ok: true, status: { status: 'open', closesInSeconds: 900 } },
      CLOSED,
    ];
    const client: LiveClient = {
      ...createLiveClient({}),
      readStatus: () => Promise.resolve(statuses.shift() ?? CLOSED),
    };
    render(<LiveHarness client={client} />);
    expect(
      await screen.findByText('Live model: open in this browser. Closes in 15m 00s.'),
    ).toBeInTheDocument();

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });

    expect(
      await screen.findByText(
        'Live model: closed on its own. Runs you start now use the scripted agent.',
      ),
    ).toBeInTheDocument();
  });

  it('formats time left like the trace does', () => {
    expect(formatTimeLeft(900)).toBe('15m 00s');
    expect(formatTimeLeft(61)).toBe('1m 01s');
    expect(formatTimeLeft(59)).toBe('59s');
  });
});

describe('Console banner', () => {
  const idleRunClient: RunClient = {
    startRun: () => Promise.resolve({ ok: false, reason: 'failed' }),
    stopRun: () => Promise.resolve({ ok: false, reason: 'failed' }),
    decideApproval: () => Promise.resolve({ ok: false, reason: 'failed' }),
    streamRun: () => Promise.resolve({ status: 'finished' }),
  };

  it('says demo mode while live is closed', async () => {
    render(<Console client={idleRunClient} liveClient={createLiveClient({})} />);

    await openLiveDisclosure();
    expect(screen.getByText('Live model: closed.')).toBeInTheDocument();
    expect(
      screen.getByText('Demo mode: scripted agent. No AI service is called. No real refunds.'),
    ).toBeInTheDocument();
  });

  it('asks for the live status again when a run starts', async () => {
    const statusReads: string[] = [];
    const liveClient: LiveClient = {
      ...createLiveClient({}),
      readStatus: () => {
        statusReads.push('read');
        return Promise.resolve(CLOSED);
      },
    };
    render(<Console client={idleRunClient} liveClient={liveClient} />);
    await openLiveDisclosure();
    expect(screen.getByText('Live model: closed.')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run' }));
      await Promise.resolve();
    });

    expect(statusReads).toHaveLength(2);
  });

  it('announces in the one live region when live closes on its own', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const liveClient = createLiveClient({
      initial: { ok: true, status: { status: 'open', closesInSeconds: 1 } },
    });
    const { container } = render(<Console client={idleRunClient} liveClient={liveClient} />);
    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    const liveRegions = container.querySelectorAll('[aria-live]');
    expect(liveRegions).toHaveLength(1);
    expect(liveRegions[0]?.textContent).toBe(
      'The live model closed on its own. Runs you start now use the scripted agent.',
    );
    expect(
      screen.getByText('Demo mode: scripted agent. No AI service is called. No real refunds.'),
    ).toBeInTheDocument();
  });

  it("announces a later run's own result, not the earlier live notice", async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const runClient: RunClient = {
      ...idleRunClient,
      startRun: () => Promise.resolve({ ok: true, runId: 'run_test' }),
      streamRun: (request) => {
        request.handlers.onEvent(
          storedEvent(1, {
            type: 'run_started',
            scenarioId: 'duplicate_charge',
            mode: 'demo',
            retryOf: null,
          }),
        );
        request.handlers.onEvent(
          storedEvent(2, {
            type: 'run_completed',
            outcome: 'no_action',
            summary: 'Nothing to do.',
          }),
        );
        return Promise.resolve({ status: 'finished' });
      },
    };
    const liveClient = createLiveClient({
      initial: { ok: true, status: { status: 'open', closesInSeconds: 1 } },
    });
    const { container } = render(<Console client={runClient} liveClient={liveClient} />);
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const liveRegion = container.querySelector('[aria-live]');
    expect(liveRegion?.textContent).toBe(
      'The live model closed on its own. Runs you start now use the scripted agent.',
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run' }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(liveRegion?.textContent).toBe('Run complete. No action taken.');
  });

  it('says live mode while live is open in this browser', async () => {
    const liveClient = createLiveClient({
      initial: { ok: true, status: { status: 'open', closesInSeconds: 900 } },
    });
    render(<Console client={idleRunClient} liveClient={liveClient} />);

    expect(
      await screen.findByText('Live mode: runs you start call a real AI model. No real refunds.'),
    ).toBeInTheDocument();
  });
});
