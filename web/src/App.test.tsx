import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App.js';

describe('App', () => {
  it('renders the level-1 heading inside the main landmark', () => {
    render(<App />);

    const main = screen.getByRole('main');
    expect(
      within(main).getByRole('heading', { level: 1, name: 'Agent Console' }),
    ).toBeInTheDocument();
  });
});
