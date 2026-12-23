import type { KeyboardEvent, ReactElement } from 'react';
import { tabForKey, type TabDefinition } from './tabs.js';

type TabButtonProps<TabName extends string> = {
  tab: TabDefinition<TabName>;
  tabs: readonly TabDefinition<TabName>[];
  selectedName: TabName;
  onSelect: (name: TabName) => void;
};

// One tab of a tablist. Every tab stays in the Tab order; arrow keys, Home and End also move
// between tabs and select the one they land on.
export function TabButton<TabName extends string>({
  tab,
  tabs,
  selectedName,
  onSelect,
}: TabButtonProps<TabName>): ReactElement {
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    const nextTab = tabForKey(tabs, tab.name, event.key);
    if (nextTab === null) {
      return;
    }
    event.preventDefault();
    onSelect(nextTab.name);
    document.getElementById(nextTab.tabId)?.focus();
  };
  return (
    <button
      type="button"
      className="tab-button"
      role="tab"
      id={tab.tabId}
      aria-controls={tab.panelId}
      aria-selected={tab.name === selectedName}
      onClick={() => {
        onSelect(tab.name);
      }}
      onKeyDown={handleKeyDown}
    >
      {tab.label}
    </button>
  );
}
