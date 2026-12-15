/**
 * How a position in source is written for a reader: one-based, `line:column`, after its module's
 * name where it has one, as traces, diagnostics and a program's interface spell it. The one
 * spelling, so a location a trace gives and one an interface gives read alike.
 */

import type { Position } from './line-map.ts';

/** `position` written one-based, `line:column`. */
export function positionText({ line, column }: Position): string {
  return `${line + 1}:${column + 1}`;
}

/** `position` in `module` written one-based, `module:line:column`. */
export function locationText(module: string, position: Position): string {
  return `${module}:${positionText(position)}`;
}
