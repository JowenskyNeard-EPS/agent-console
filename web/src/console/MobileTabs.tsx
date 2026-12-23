import type { ReactElement, RefObject } from 'react';
import { TabButton } from './TabButton.js';
import { INSPECTOR_TABS, MOBILE_TABS, RUN_TAB, type MobileTab } from './tabs.js';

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
        <TabButton tab={RUN_TAB} tabs={MOBILE_TABS} selectedName={tab} onSelect={onTab} />
        {showBadge ? (
          <button type="button" className="decision-badge" ref={badgeRef} onClick={onBadge}>
            Needs your decision
          </button>
        ) : null}
      </div>
      {INSPECTOR_TABS.map((inspectorTab) => (
        <TabButton
          key={inspectorTab.name}
          tab={inspectorTab}
          tabs={MOBILE_TABS}
          selectedName={tab}
          onSelect={onTab}
        />
      ))}
    </div>
  );
}
