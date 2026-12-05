/**
 * A problem found in a source, reported by any phase.
 *
 * Diagnostics are plain values that each phase returns with its result. There is no global sink,
 * so a phase stays a pure function, and the LSP can keep the diagnostics of one snapshot without
 * caring which phase produced them.
 *
 * A diagnostic holds only a span, not a file. Every phase result belongs to one source, and the
 * layer that aggregates results across modules pairs them with their module. Inside a phase that
 * keeps its results across edits, a diagnostic points at a span anchored to the syntax
 * (compiler/syntax/tree/positions.ts); it leaves the phase with the text span that becomes.
 *
 * A diagnostic may name related locations: other places that explain it, such as the steps of a
 * path. Unlike its own span, one may stand in another module, so it carries that module's id, typed
 * by the phase that names modules (`Module`). Typed without one, a diagnostic has none: every phase
 * makes those, and only the checker relates places. A reader of any takes `Diagnostic<Span,
 * string>`.
 *
 * A diagnostic keeps the arguments its message was made from, so a tool acting on one (a rewrite, a
 * quick fix) reads them typed through the factory that made it (catalog.ts `argumentsOf`), never
 * from the message's wording, which may change.
 */

import { compareOrdered } from '../language/values/order.ts';
import type { Span } from '../text/span.ts';

/**
 * A hint is advice on correct code (proposal 22, §7): an editor shows it, and the CLI, whose
 * reports are the problems a source has, leaves it out.
 */
export type Severity = 'error' | 'warning' | 'hint';

export interface Diagnostic<Where = Span, Module extends string = never> {
  readonly code: number;
  readonly severity: Severity;
  readonly message: string;
  readonly span: Where;
  /** What its message was made from, read through its factory's `argumentsOf`. */
  readonly arguments: readonly unknown[];
  /** Other places that explain it, in the order a reader follows them. */
  readonly related: readonly RelatedLocation<Where, Module>[];
}

/** A place that explains a diagnostic, in `module`: an editor shows `message` there. */
interface RelatedLocation<Where = Span, Module extends string = string> {
  readonly message: string;
  readonly module: Module;
  readonly span: Where;
}

/**
 * The order diagnostics are listed in: by position, then code and message, so one source always
 * lists its diagnostics alike, whichever phase found each first.
 */
export function compareDiagnostics(
  first: Diagnostic<Span, string>,
  second: Diagnostic<Span, string>,
): number {
  return (
    first.span.start - second.span.start ||
    first.span.end - second.span.end ||
    first.code - second.code ||
    compareOrdered(first.message, second.message)
  );
}

/** Whether `diagnostic` is an error: what fails a check and stops a program from compiling. */
export function isError(diagnostic: Diagnostic<unknown, string>): boolean {
  return diagnostic.severity === 'error';
}

/** Whether `diagnostic` is a problem, a report's to list: a hint is advice an editor shows. */
export function isProblem(diagnostic: Diagnostic<unknown, string>): boolean {
  return diagnostic.severity !== 'hint';
}
