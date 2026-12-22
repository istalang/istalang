/**
 * How a run fails, as the language defines its outcomes (§12 panics, §14 fuel, §5.1 a build-time
 * run's refused capabilities): the one shape every layer reads, so the checker's constant evaluator
 * (compiler/checker, design orm-foundations §4) and the runtime's live start share it without
 * importing each other. A failure is a variant of its own per meaning, never a panic message to
 * match: running out of fuel and a refused capability are no panics.
 */

/** A capability a build-time run is refused (§5.1): the clock, randomness, the log, the host. */
export type RefusedCapability = 'clock' | 'random' | 'log' | 'host';

/** How a run ended without a value, with the trace of where it stood. */
export type RunFailure =
  | { readonly kind: 'panicked'; readonly message: string; readonly trace: string }
  | { readonly kind: 'refused'; readonly capability: RefusedCapability; readonly trace: string }
  | { readonly kind: 'outOfFuel'; readonly trace: string };
