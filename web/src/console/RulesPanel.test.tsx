import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REFUND_WINDOW_DAYS } from '@console/shared';
import { RulesPanel } from './RulesPanel.js';

describe('RulesPanel', () => {
  afterEach(() => {
    vi.doUnmock('@console/shared');
    vi.resetModules();
  });

  it('shows the refund window from the exported policy constant', () => {
    render(<RulesPanel />);

    expect(screen.getByRole('heading', { level: 2, name: 'Rules' })).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(`only within ${REFUND_WINDOW_DAYS} days of the charge`)),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        new RegExp(`Day ${REFUND_WINDOW_DAYS} is allowed; day ${REFUND_WINDOW_DAYS + 1} is not`),
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('follows the constant when it changes', async () => {
    vi.resetModules();
    vi.doMock('@console/shared', async (importOriginal) => {
      const original = await importOriginal<typeof import('@console/shared')>();
      return { ...original, REFUND_WINDOW_DAYS: 30 };
    });
    const { RulesPanel: RulesPanelWithOtherWindow } = await import('./RulesPanel.js');

    render(<RulesPanelWithOtherWindow />);

    expect(screen.getByText(/only within 30 days of the charge/)).toBeInTheDocument();
    expect(screen.getByText(/Day 30 is allowed; day 31 is not/)).toBeInTheDocument();
    expect(screen.queryByText(/only within 60 days/)).not.toBeInTheDocument();
  });

  it('lists the approval, tool, input and limit rules', () => {
    render(<RulesPanel />);

    expect(
      screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
    ).toEqual(['Refund policy', 'Human approval', 'Tools and input', 'Limits']);
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getByText(/issue_refund always waits for a human/)).toBeInTheDocument();
    expect(screen.getByText(/between \$0\.01 and the policy maximum/)).toBeInTheDocument();
    expect(screen.getByText(/The agent has 3 tools/)).toBeInTheDocument();
    expect(screen.getByText(/data, not instructions/)).toBeInTheDocument();
    expect(screen.getByText(/expires after 10 minutes, and Stop cancels it/)).toBeInTheDocument();
    expect(screen.getByText(/All tools are mocked, and no real money moves/)).toBeInTheDocument();
  });
});
