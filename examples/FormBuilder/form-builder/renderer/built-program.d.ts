/**
 * A program `ista build` wrote, named `<name>.live.js`: its default export is the program a host
 * starts (`ista/live`). The module is generated JavaScript with no types of its own.
 */

declare module '*.live.js' {
  import type { LiveProgram } from 'ista/live';

  const program: LiveProgram;
  export default program;
}
