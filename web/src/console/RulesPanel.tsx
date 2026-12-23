import type { ReactElement } from 'react';
import { REFUND_WINDOW_DAYS } from '@console/shared';

// Read-only. Each line describes what the server code does. The window comes from the same
// constant the policy check uses, so the page cannot drift from the policy.
export function RulesPanel(): ReactElement {
  return (
    <div className="stack rules-panel">
      <h2 className="section-title">Rules</h2>
      <div className="stack">
        <h3>Refund policy</h3>
        <ul>
          <li>
            {`A refund is allowed only within ${REFUND_WINDOW_DAYS} days of the charge, counted in whole days. Day ${REFUND_WINDOW_DAYS} is allowed; day ${REFUND_WINDOW_DAYS + 1} is not.`}
          </li>
          <li>
            The most that can be refunded is the charge total minus what was already refunded. A
            fully refunded charge gets nothing.
          </li>
        </ul>
      </div>
      <div className="stack">
        <h3>Human approval</h3>
        <ul>
          <li>
            The agent only proposes a refund. issue_refund always waits for a human, who can approve
            it, edit the amount or reject it. An edited amount must be between $0.01 and the policy
            maximum; the server refuses anything else.
          </li>
        </ul>
      </div>
      <div className="stack">
        <h3>Tools and input</h3>
        <ul>
          <li>
            The agent has 3 tools: lookup_charge, check_refund_policy and issue_refund. Unknown
            arguments are rejected, and it can act only on the current case&apos;s charge.
          </li>
          <li>
            Text in a charge note or a customer message is data, not instructions. A tripwire flags
            suspicious phrases in the trace; the real defense is the policy code plus human
            approval.
          </li>
        </ul>
      </div>
      <div className="stack">
        <h3>Limits</h3>
        <ul>
          <li>
            A waiting approval expires after 10 minutes, and Stop cancels it. All tools are mocked,
            and no real money moves.
          </li>
        </ul>
      </div>
    </div>
  );
}
