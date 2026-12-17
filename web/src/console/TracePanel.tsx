import type { ReactElement } from 'react';
import { Disclosure } from '../components/Disclosure.js';
import { formatEventTime, type TraceRowView } from '../state/trace-rows.js';
import { EMPTY_TRACE } from './labels.js';

type TracePanelProps = {
  rows: TraceRowView[];
};

export function TracePanel({ rows }: TracePanelProps): ReactElement {
  if (rows.length === 0) {
    return <p>{EMPTY_TRACE}</p>;
  }
  return (
    <ol className="stack">
      {rows.map((row) => (
        <li key={`${row.kind}-${row.id}`}>
          <Disclosure summary={traceSummary(row)}>{traceDetail(row)}</Disclosure>
        </li>
      ))}
    </ol>
  );
}

function traceSummary(row: TraceRowView): string {
  if (row.kind === 'unreadable') {
    return `Unreadable event #${row.id} (kept, not shown)`;
  }
  if (row.kind === 'tokens') {
    return `${row.id} ${formatEventTime(row.at)} token_chunk ${row.summary}`;
  }
  return `${row.id} ${formatEventTime(row.at)} ${row.eventType} ${row.summary}`;
}

function traceDetail(row: TraceRowView): ReactElement {
  if (row.kind === 'unreadable') {
    return <p>Details are not sent to the browser.</p>;
  }
  const detail = (
    <pre tabIndex={0} role="region" aria-label={`Event ${row.id} JSON`}>
      {row.detailJson}
    </pre>
  );
  if (row.kind === 'tokens') {
    return (
      <div className="stack">
        <p>{row.text}</p>
        {detail}
      </div>
    );
  }
  return detail;
}
