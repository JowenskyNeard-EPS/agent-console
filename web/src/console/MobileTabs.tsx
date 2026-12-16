import type { ReactElement, RefObject } from 'react';
import type { MobileTab } from './useFocusOnState.js';

type MobileTabsProps = {
  tab: MobileTab;
  showBadge: boolean;
  badgeRef: RefObject<HTMLButtonElement | null>;
  onTab: (tab: MobileTab) => void;
  onBadge: () => void;
};

export function MobileTabs({
  tab,
  showBadge,
  badgeRef,
  onTab,
  onBadge,
}: MobileTabsProps): ReactElement {
  return (
    <div className="mobile-tabs" role="tablist" aria-label="Sections">
      <div className="mobile-tab">
        <TabButton
          id="run-tab"
          label="Run"
          selected={tab === 'run'}
          controls="agent-run"
          onClick={() => onTab('run')}
        />
        {showBadge ? (
          <button type="button" className="decision-badge" ref={badgeRef} onClick={onBadge}>
            Needs your decision
          </button>
        ) : null}
      </div>
      <TabButton
        id="mobile-trace-tab"
        label="Trace"
        selected={tab === 'trace'}
        controls="trace-panel"
        onClick={() => onTab('trace')}
      />
      <TabButton
        id="mobile-developer-tab"
        label="Developer"
        selected={tab === 'developer'}
        controls="developer-panel"
        onClick={() => onTab('developer')}
      />
    </div>
  );
}

function TabButton(props: {
  id: string;
  label: string;
  selected: boolean;
  controls: string;
  onClick: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      className="tab-button"
      role="tab"
      id={props.id}
      aria-controls={props.controls}
      aria-selected={props.selected}
      onClick={props.onClick}
    >
      {props.label}
    </button>
  );
}
