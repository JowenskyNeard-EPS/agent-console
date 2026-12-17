import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { reduceRun } from '../state/run-state.js';
import { DeveloperPanel } from './DeveloperPanel.js';

describe('DeveloperPanel', () => {
  it('makes the transition table scroll area focusable with an accessible name', () => {
    render(<DeveloperPanel view={reduceRun([])} />);

    const scrollArea = screen.getByRole('region', { name: 'Transition table scroll area' });
    expect(scrollArea).toHaveAttribute('tabindex', '0');
    expect(scrollArea).toHaveAccessibleName('Transition table scroll area');
    expect(screen.getByRole('table', { name: 'Transition table' })).toBeInTheDocument();
  });
});
