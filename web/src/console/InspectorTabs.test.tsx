import { fireEvent, render, screen } from '@testing-library/react';
import { createRef, useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { reduceRun } from '../state/run-state.js';
import { Inspector } from './Inspector.js';
import { MobileTabs } from './MobileTabs.js';
import type { InspectorTab, MobileTab } from './tabs.js';

function DesktopInspector(): ReactElement {
  const [tab, setTab] = useState<InspectorTab>('developer');
  return (
    <Inspector
      hidden={false}
      showTabs
      tab={tab}
      traceRows={[]}
      view={reduceRun([])}
      onTab={setTab}
    />
  );
}

function NarrowScreen({ showBadge = false }: { showBadge?: boolean }): ReactElement {
  const [tab, setTab] = useState<MobileTab>('run');
  return (
    <>
      <MobileTabs
        tab={tab}
        showBadge={showBadge}
        badgeRef={createRef<HTMLButtonElement>()}
        onTab={setTab}
        onBadge={vi.fn()}
      />
      <main id="agent-run" hidden={tab !== 'run'} />
      <Inspector
        hidden={tab === 'run'}
        showTabs={false}
        tab={tab === 'run' ? 'developer' : tab}
        traceRows={[]}
        view={reduceRun([])}
        onTab={vi.fn()}
      />
    </>
  );
}

function tabNames(): string[] {
  return screen.getAllByRole('tab').map((tab) => tab.textContent ?? '');
}

function expectSelected(name: string): void {
  const tab = screen.getByRole('tab', { name });
  expect(tab).toHaveAttribute('aria-selected', 'true');
  expect(tab).toHaveFocus();
  const panelId = tab.getAttribute('aria-controls') ?? '';
  const panel = document.getElementById(panelId);
  expect(panel).not.toBeNull();
  expect(panel).toBeVisible();
}

describe('desktop inspector tabs', () => {
  it('shows Trace, Developer, Transitions, Rules with Developer selected', () => {
    render(<DesktopInspector />);

    expect(tabNames()).toEqual(['Trace', 'Developer', 'Transitions', 'Rules']);
    expect(screen.getByRole('tab', { name: 'Developer' })).toHaveAttribute('aria-selected', 'true');
    for (const tab of screen.getAllByRole('tab')) {
      const panel = document.getElementById(tab.getAttribute('aria-controls') ?? '');
      expect(panel).toHaveAttribute('role', 'tabpanel');
      expect(panel).toHaveAttribute('aria-labelledby', tab.id);
    }
  });

  it('switches panels on click', () => {
    render(<DesktopInspector />);

    fireEvent.click(screen.getByRole('tab', { name: 'Transitions' }));
    expect(screen.getByRole('tabpanel', { name: 'Transitions' })).toBeVisible();
    expect(screen.getByRole('table', { name: 'Transition table' })).toBeVisible();

    fireEvent.click(screen.getByRole('tab', { name: 'Rules' }));
    expect(screen.getByRole('tabpanel', { name: 'Rules' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: 'Rules' })).toBeVisible();
  });

  it('moves and selects with the arrow keys, Home and End', () => {
    render(<DesktopInspector />);
    const developer = screen.getByRole('tab', { name: 'Developer' });
    developer.focus();

    fireEvent.keyDown(developer, { key: 'ArrowRight' });
    expectSelected('Transitions');
    fireEvent.keyDown(document.activeElement as Element, { key: 'End' });
    expectSelected('Rules');
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' });
    expectSelected('Trace');
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowLeft' });
    expectSelected('Rules');
    fireEvent.keyDown(document.activeElement as Element, { key: 'Home' });
    expectSelected('Trace');
  });

  it('leaves other keys alone', () => {
    render(<DesktopInspector />);
    const developer = screen.getByRole('tab', { name: 'Developer' });
    developer.focus();

    fireEvent.keyDown(developer, { key: 'ArrowDown' });

    expect(developer).toHaveFocus();
    expect(developer).toHaveAttribute('aria-selected', 'true');
  });
});

describe('mobile tabs', () => {
  it('shows Run, Trace, Developer, Transitions, Rules, each pointing at a real panel', () => {
    render(<NarrowScreen />);

    expect(tabNames()).toEqual(['Run', 'Trace', 'Developer', 'Transitions', 'Rules']);
    for (const tab of screen.getAllByRole('tab')) {
      expect(document.getElementById(tab.getAttribute('aria-controls') ?? '')).not.toBeNull();
    }
    const ids = screen.getAllByRole('tab').map((tab) => tab.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('switches every tab and names the open panel after its tab', () => {
    render(<NarrowScreen />);

    for (const name of ['Trace', 'Developer', 'Transitions', 'Rules']) {
      fireEvent.click(screen.getByRole('tab', { name }));
      expect(screen.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('tabpanel', { name })).toBeVisible();
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Run' }));
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
  });

  it('wraps from Run to Rules with ArrowLeft and skips the decision badge', () => {
    render(<NarrowScreen showBadge />);
    const run = screen.getByRole('tab', { name: 'Run' });
    run.focus();

    fireEvent.keyDown(run, { key: 'ArrowLeft' });
    expectSelected('Rules');
    fireEvent.keyDown(document.activeElement as Element, { key: 'Home' });
    expectSelected('Run');
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' });
    expectSelected('Trace');
  });
});
