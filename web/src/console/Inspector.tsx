import type { ReactElement } from 'react';
import type { RunViewState } from '../state/run-state.js';
import type { TraceRowView } from '../state/trace-rows.js';
import { DeveloperPanel } from './DeveloperPanel.js';
import { RulesPanel } from './RulesPanel.js';
import { TabButton } from './TabButton.js';
import { INSPECTOR_TABS, type InspectorTab } from './tabs.js';
import { TracePanel } from './TracePanel.js';
import { TransitionsPanel } from './TransitionsPanel.js';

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
        {INSPECTOR_TABS.map((inspectorTab) => (
          <div
            key={inspectorTab.name}
            role="tabpanel"
            id={inspectorTab.panelId}
            aria-labelledby={inspectorTab.tabId}
            hidden={tab !== inspectorTab.name}
          >
            <InspectorPanel tab={inspectorTab.name} traceRows={traceRows} view={view} />
          </div>
        ))}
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
      {INSPECTOR_TABS.map((inspectorTab) => (
        <TabButton
          key={inspectorTab.name}
          tab={inspectorTab}
          tabs={INSPECTOR_TABS}
          selectedName={tab}
          onSelect={onTab}
        />
      ))}
    </div>
  );
}

function InspectorPanel({
  tab,
  traceRows,
  view,
}: {
  tab: InspectorTab;
  traceRows: TraceRowView[];
  view: RunViewState;
}): ReactElement {
  if (tab === 'trace') {
    return <TracePanel rows={traceRows} />;
  }
  if (tab === 'developer') {
    return <DeveloperPanel view={view} />;
  }
  if (tab === 'transitions') {
    return <TransitionsPanel highlight={view.lastTransition} />;
  }
  return <RulesPanel />;
}
