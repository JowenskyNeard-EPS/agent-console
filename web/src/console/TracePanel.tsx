import type { ReactElement } from 'react';
import { Disclosure } from '../components/Disclosure.js';
import { formatEventTime, type TraceRowView } from '../state/trace-rows.js';
import { EMPTY_TRACE } from './labels.js';
import { useFrozenEnter } from './useFrozenEnter.js';
import { useHasPainted } from './useHasPainted.js';

type TracePanelProps = {
  rows: TraceRowView[];
};

export const NEEDS_ATTENTION_TEXT = 'Needs attention:';

export function TracePanel({ rows }: TracePanelProps): ReactElement {
  const hasPainted = useHasPainted();
  if (rows.length === 0) {
    return <p>{EMPTY_TRACE}</p>;
  }
  return (
    // role="list" keeps list semantics in Safari, which drops them when list-style is none.
    <ol className="stack trace-list" role="list">
      {rows.map((row) => (
        <TraceRow key={`${row.kind}-${row.id}`} row={row} hasPainted={hasPainted} />
      ))}
    </ol>
  );
}

function TraceRow({ row, hasPainted }: { row: TraceRowView; hasPainted: boolean }): ReactElement {
  const arrivedAt = row.kind === 'unreadable' ? null : row.at;
  const shouldEnter = useFrozenEnter(hasPainted, arrivedAt);
  return (
    <li key={`${row.kind}-${row.id}`} className={traceRowClass(row, shouldEnter)}>
      <Disclosure summary={<TraceSummary row={row} />}>{traceDetail(row)}</Disclosure>
    </li>
  );
}

function traceRowClass(row: TraceRowView, shouldEnter: boolean): string {
  const indentClass = row.isIndented ? 'trace-row trace-row--indented' : 'trace-row';
  if (shouldEnter) {
    return `${indentClass} row-enter`;
  }
  return indentClass;
}

// Spaces between the spans keep the button's accessible name readable.
function TraceSummary({ row }: { row: TraceRowView }): ReactElement {
  if (row.kind === 'unreadable') {
    return <span className="trace-summary">{`Unreadable event #${row.id} (kept, not shown)`}</span>;
  }
  const eventType = row.kind === 'tokens' ? 'token_chunk' : row.eventType;
  const hasAttention = row.kind === 'event' && row.needsAttention;
  return (
    <span className="trace-row-content">
      <span className="trace-meta">
        <span>{row.id}</span> <span>{formatEventTime(row.at)}</span>{' '}
        {row.relativeTime === null ? null : <span>{row.relativeTime}</span>}{' '}
        {row.isIndented && row.step !== null ? <span>{`Step ${row.step}`}</span> : null}{' '}
        <span>{eventType}</span>
      </span>{' '}
      <span className="trace-summary">
        {hasAttention ? <AttentionMarker /> : null}
        {hasAttention ? ' ' : null}
        {row.summary}
      </span>
    </span>
  );
}

function AttentionMarker(): ReactElement {
  return (
    <span className="trace-attention">
      <svg className="trace-attention-icon" viewBox="0 0 16 16" aria-hidden="true">
        <polygon points="8,2 14,13 2,13" />
        <path d="M8 6 L8 9 M8 11 L8 11.5" />
      </svg>
      {NEEDS_ATTENTION_TEXT}
    </span>
  );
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
