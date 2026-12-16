import { useEffect, useState } from 'react';

const NARROW_QUERY = '(max-width: 63.99rem)';

export function useNarrowScreen(): boolean {
  const [isNarrow, setIsNarrow] = useState(readNarrow);

  useEffect(() => {
    const media = matchNarrow();
    if (media === null) {
      return undefined;
    }
    const onChange = (): void => {
      setIsNarrow(media.matches);
    };
    media.addEventListener('change', onChange);
    return () => {
      media.removeEventListener('change', onChange);
    };
  }, []);

  return isNarrow;
}

function readNarrow(): boolean {
  const media = matchNarrow();
  if (media === null) {
    return false;
  }
  return media.matches;
}

function matchNarrow(): MediaQueryList | null {
  if (typeof window.matchMedia !== 'function') {
    return null;
  }
  return window.matchMedia(NARROW_QUERY);
}
