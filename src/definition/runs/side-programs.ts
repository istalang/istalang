/**
 * A side program (docs/arch/architecture.md, Build-time execution): compiled code the build runs
 * beside the program it builds, never into it, as the interface's leaves are written. Lowering
 * makes one (compiler/lowering/synthesized/side-programs/side-calls.ts), the runtime runs it
 * (runtime/host/side-program.ts), and a composition root hands the one to the other, so the
 * compiler reaches no runtime.
 */

import type { Definition } from '../tables/index.ts';
import type { LiveEnd } from './live-ends.ts';

/** What a side program's start may spend unless an app says more (§14, §17.3): about a second. */
export const defaultSideFuel = 50_000_000;

/** A side program: its Definition, and the key of each start it runs, in order. */
export interface SideProgram {
  readonly definition: Definition;
  readonly keys: readonly string[];
}

/**
 * What runs side programs: each start of one, each ending on its own, now. A side call is simple
 * code (the checker refuses a marked callee), so it returns at once, and the checker runs it while
 * it checks, which is synchronous.
 */
export interface SideProgramRunner {
  readonly run: (program: SideProgram) => readonly LiveEnd[];
}
