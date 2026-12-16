export function readRunParam(): string | null {
  const value = new URLSearchParams(window.location.search).get('run');
  if (value === null || value.trim().length === 0) {
    return null;
  }
  return value;
}

export function replaceRunSearch(runId: string | null): void {
  const url = new URL(window.location.href);
  if (runId === null) {
    url.searchParams.delete('run');
  } else {
    url.searchParams.set('run', runId);
  }
  const next = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(null, '', next);
}
