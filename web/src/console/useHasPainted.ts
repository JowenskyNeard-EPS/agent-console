import { useEffect } from 'react';
import { markPagePainted, pageHasPainted } from './page-paint.js';

export function useHasPainted(): boolean {
  useEffect(() => {
    markPagePainted();
  }, []);
  return pageHasPainted();
}
