/**
 * Literal nodes keep what later phases need without rereading source text (§3.1).
 * Fractions retain the digits needed for contextual construction, integers their exact value,
 * durations their milliseconds, and strings their decoded text.
 */

import type { NodeOf } from '../../tree/node.ts';

interface IntegerLiteral extends NodeOf<'IntegerLiteral'> {
  readonly value: bigint;
}

interface FloatLiteral extends NodeOf<'FloatLiteral'> {
  readonly spelling: string;
}

/** `5d`: the value is in milliseconds. */
export interface DurationLiteral extends NodeOf<'DurationLiteral'> {
  readonly value: bigint;
}

/** The decoded text, escapes resolved. */
export interface StringLiteral extends NodeOf<'StringLiteral'> {
  readonly value: string;
}

interface BooleanLiteral extends NodeOf<'BooleanLiteral'> {
  readonly value: boolean;
}

type NoneLiteral = NodeOf<'NoneLiteral'>;

/**
 * A regex is syntactic sugar for its std struct. Its effective pattern includes the inline flags.
 */
export interface RegexLiteral extends NodeOf<'RegexLiteral'> {
  readonly pattern: string;
}

export type Literal =
  | IntegerLiteral
  | FloatLiteral
  | DurationLiteral
  | StringLiteral
  | BooleanLiteral
  | NoneLiteral;
