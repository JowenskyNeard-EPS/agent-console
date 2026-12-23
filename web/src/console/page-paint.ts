// False until the first paint. Rows that mount on that first render stay still.
let hasPainted = false;

export function markPagePainted(): void {
  hasPainted = true;
}

export function pageHasPainted(): boolean {
  return hasPainted;
}
