import { useState } from 'react';
import { shouldAnimateArrival } from './row-enter.js';

// Freeze the choice on the row's first render so a later paint cannot start an animation
// on a row that was already on the page.
export function useFrozenEnter(hasPainted: boolean, arrivedAt: string | null): boolean {
  const [shouldEnter] = useState(() => shouldAnimateArrival(hasPainted, arrivedAt));
  return shouldEnter;
}
