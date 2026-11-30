/**
 * The build's modules (`dist/`), for a benchmark timing the code that ships: Node loads them itself
 * (vitest.config.ts), not vitest's module runner, whose export getters cost a call across modules
 * more than the call.
 */

/** The build's folder, `dist/`, which the test setup builds before any test runs. */
export const distRoot = new URL('../dist/', import.meta.url);

/** The built module at `path` under `dist/`, typed as its source. */
export async function built<Module>(path: string): Promise<Module> {
  return (await import(new URL(path, distRoot).href)) as Module;
}
