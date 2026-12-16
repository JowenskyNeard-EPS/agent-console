declare module 'node:fs' {
  export type DirectoryEntry = {
    name: string;
    isDirectory: () => boolean;
  };

  export function readFileSync(path: string, encoding: 'utf8'): string;

  export function readdirSync(path: string, options: { withFileTypes: true }): DirectoryEntry[];
}

declare module 'node:path' {
  export function join(...parts: string[]): string;
}

declare module 'node:process' {
  export function cwd(): string;
}
