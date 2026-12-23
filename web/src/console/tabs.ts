export type InspectorTab = 'trace' | 'developer' | 'transitions' | 'rules';
export type MobileTab = 'run' | InspectorTab;

export type TabDefinition<TabName extends string> = {
  name: TabName;
  label: string;
  tabId: string;
  panelId: string;
};

// The one list of tabs. The desktop tablist and the mobile tablist never show at the same time,
// so both use the same tab ids, and every panel's aria-labelledby points at a tab that exists.
export const INSPECTOR_TABS: readonly TabDefinition<InspectorTab>[] = [
  { name: 'trace', label: 'Trace', tabId: 'trace-tab', panelId: 'trace-panel' },
  { name: 'developer', label: 'Developer', tabId: 'developer-tab', panelId: 'developer-panel' },
  {
    name: 'transitions',
    label: 'Transitions',
    tabId: 'transitions-tab',
    panelId: 'transitions-panel',
  },
  { name: 'rules', label: 'Rules', tabId: 'rules-tab', panelId: 'rules-panel' },
];

export const RUN_TAB: TabDefinition<'run'> = {
  name: 'run',
  label: 'Run',
  tabId: 'run-tab',
  panelId: 'agent-run',
};

export const MOBILE_TABS: readonly TabDefinition<MobileTab>[] = [RUN_TAB, ...INSPECTOR_TABS];

// Arrow keys move along the tablist and wrap; Home and End jump to the ends. Any other key
// returns null, so the browser keeps its own behaviour.
export function tabForKey<TabName extends string>(
  tabs: readonly TabDefinition<TabName>[],
  currentName: TabName,
  key: string,
): TabDefinition<TabName> | null {
  const currentIndex = tabs.findIndex((tab) => tab.name === currentName);
  if (currentIndex === -1 || tabs.length === 0) {
    return null;
  }
  const lastIndex = tabs.length - 1;
  if (key === 'ArrowRight') {
    return tabs[currentIndex === lastIndex ? 0 : currentIndex + 1] ?? null;
  }
  if (key === 'ArrowLeft') {
    return tabs[currentIndex === 0 ? lastIndex : currentIndex - 1] ?? null;
  }
  if (key === 'Home') {
    return tabs[0] ?? null;
  }
  if (key === 'End') {
    return tabs[lastIndex] ?? null;
  }
  return null;
}
