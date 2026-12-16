import type { ReactElement } from 'react';
import type { RunViewState } from '../state/run-state.js';
import type { TraceRowView } from '../state/trace-rows.js';
import { DeveloperPanel } from './DeveloperPanel.js';
import { TracePanel } from './TracePanel.js';

type InspectorTab = 'trace' | 'developer';

type InspectorProps = {
  hidden: boolean;
  showTabs: boolean;
  tab: InspectorTab;
  traceRows: TraceRowView[];
  view: RunViewState;
  onTab: (tab: InspectorTab) => void;
};

export function Inspector({
  hidden,
  showTabs,
  tab,
  traceRows,
  view,
  onTab,
}: InspectorProps): ReactElement {
  return (
    <aside aria-label="Inspector" hidden={hidden}>
      <div className="stack">
        {showTabs ? <InspectorTabs tab={tab} onTab={onTab} /> : null}
        <div role="tabpanel" id="trace-panel" aria-labelledby="trace-tab" hidden={tab !== 'trace'}>
          <TracePanel rows={traceRows} />
        </div>
        <div
          role="tabpanel"
          id="developer-panel"
          aria-labelledby="developer-tab"
          hidden={tab !== 'developer'}
        >
          <DeveloperPanel view={view} />
        </div>
      </div>
    </aside>
  );
}

function InspectorTabs({
  tab,
  onTab,
}: {
  tab: InspectorTab;
  onTab: (tab: InspectorTab) => void;
}): ReactElement {
  return (
    <div className="inspector-tabs" role="tablist" aria-label="Inspector">
      <button
        type="button"
        className="tab-button"
        role="tab"
        id="trace-tab"
        aria-controls="trace-panel"
        aria-selected={tab === 'trace'}
        onClick={() => {
          onTab('trace');
        }}
      >
        Trace
      </button>
      <button
        type="button"
        className="tab-button"
        role="tab"
        id="developer-tab"
        aria-controls="developer-panel"
        aria-selected={tab === 'developer'}
        onClick={() => {
          onTab('developer');
        }}
      >
        Developer
      </button>
    </div>
  );
}
