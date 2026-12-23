import { describe, expect, it } from 'vitest';
import { INSPECTOR_TABS, MOBILE_TABS, tabForKey } from './tabs.js';

describe('tab list', () => {
  it('orders the desktop tabs Trace, Developer, Transitions, Rules', () => {
    expect(INSPECTOR_TABS.map((tab) => tab.label)).toEqual([
      'Trace',
      'Developer',
      'Transitions',
      'Rules',
    ]);
  });

  it('puts Run first on mobile, then the same four tabs', () => {
    expect(MOBILE_TABS.map((tab) => tab.label)).toEqual([
      'Run',
      'Trace',
      'Developer',
      'Transitions',
      'Rules',
    ]);
  });

  it('gives every tab and panel a unique id', () => {
    const tabIds = MOBILE_TABS.map((tab) => tab.tabId);
    const panelIds = MOBILE_TABS.map((tab) => tab.panelId);
    expect(new Set(tabIds).size).toBe(tabIds.length);
    expect(new Set(panelIds).size).toBe(panelIds.length);
    expect(tabIds.some((tabId) => panelIds.includes(tabId))).toBe(false);
  });
});

describe('tabForKey', () => {
  it('moves right and left and wraps at the ends', () => {
    expect(tabForKey(INSPECTOR_TABS, 'trace', 'ArrowRight')?.name).toBe('developer');
    expect(tabForKey(INSPECTOR_TABS, 'rules', 'ArrowRight')?.name).toBe('trace');
    expect(tabForKey(INSPECTOR_TABS, 'developer', 'ArrowLeft')?.name).toBe('trace');
    expect(tabForKey(INSPECTOR_TABS, 'trace', 'ArrowLeft')?.name).toBe('rules');
  });

  it('jumps to the first and last tab with Home and End', () => {
    expect(tabForKey(MOBILE_TABS, 'developer', 'Home')?.name).toBe('run');
    expect(tabForKey(MOBILE_TABS, 'developer', 'End')?.name).toBe('rules');
  });

  it('ignores every other key', () => {
    expect(tabForKey(INSPECTOR_TABS, 'trace', 'Enter')).toBeNull();
    expect(tabForKey(INSPECTOR_TABS, 'trace', 'ArrowDown')).toBeNull();
    expect(tabForKey(INSPECTOR_TABS, 'trace', 'Tab')).toBeNull();
  });
});
