/**
 * Operators (spec §10.2) as data: each one's precedence, associativity, what it means, and the
 * operands it refuses without parentheses. The language fixes them, so they live with the syntax
 * contract: the parser builds its operator parselets from these tables, the checker and lowering
 * dispatch on an operator's meaning, and the formatter will decide where parentheses are needed
 * from the same levels. An operator is spelled once, here.
 *
 * Levels are listed from loosest to tightest, the §10.3 table read bottom-up, so a level's position
 * is its binding power. Operators on one level associate to the left unless their entry says
 * otherwise.
 */

import {
  operatorFunctions,
  recordingFunctions,
} from '../../../../foundation/language/well-known/implicit-calls.ts';
import type { TokenKind } from '../../tokens/index.ts';
import type { PrecedenceLevel } from './precedence.ts';

/** The relation `op_compare`'s int is in for an ordering operator (§10.2). */
export type Relation = 'less' | 'lessOrEqual' | 'greater' | 'greaterOrEqual';

/** What a binary operator does (§10.2). */
export type BinaryMeaning =
  /**
   * Calls `function` with both operands, so a type gives it meaning through the function's trait.
   */
  | { readonly kind: 'call'; readonly function: string }
  /** Calls `function`, `op_compare`, and is whether its int is in `relation`. */
  | {
      readonly kind: 'order';
      readonly function: typeof operatorFunctions.compare;
      readonly relation: Relation;
    }
  /** The built-in `==` every type has, negated for `!=`. */
  | { readonly kind: 'equality'; readonly negated: boolean }
  /** `and` and `or`: on bools, the right side run, and given, only when the left one is `rightWhen`. */
  | { readonly kind: 'logic'; readonly rightWhen: boolean }
  /** `??`: the left side's value inside an optional, else the right side (§10.4). */
  | { readonly kind: 'coalesce' }
  /** `in` and `not in`: whether the right side contains the left, as `function` called on both says. */
  | { readonly kind: 'membership'; readonly function: 'includes'; readonly negated: boolean };

/** A function a type declares to record an operator rather than decide it (§10.2). */
export type RecordingFunction = (typeof recordingFunctions)[keyof typeof recordingFunctions];

export interface BinaryOperatorEntry {
  readonly level: PrecedenceLevel;
  /** Left unless stated: `2 ** 3 ** 2` is `2 ** (3 ** 2)`. */
  readonly associativity?: 'right';
  readonly meaning: BinaryMeaning;
  /** The function a recording type gives this one its meaning by; `!=` negates what `==` gives. */
  readonly recordedBy?: RecordingFunction;
  /** Operators an operand of this one may not use unless parenthesized (§10.3). */
  readonly refusesUnparenthesized?: readonly TokenKind[];
  /**
   * Whether a prefix-level operator directly on the left operand needs parentheses: `-2 ** 2`
   * could be `(-2) ** 2` or `-(2 ** 2)`, and languages disagree.
   */
  readonly refusesPrefixedLeft?: boolean;
}

const call = (name: string) => ({ kind: 'call', function: name }) as const;
const order = (relation: Relation) =>
  ({ kind: 'order', function: operatorFunctions.compare, relation }) as const;
const membership = (negated: boolean) =>
  ({ kind: 'membership', function: 'includes', negated }) as const;

/**
 * Every binary operator, by its spelling. Every spelling but `not in` is a token kind; that one is
 * two words.
 */
export const binaryOperators = {
  '??': { level: 'coalesce', meaning: { kind: 'coalesce' }, refusesUnparenthesized: ['and', 'or'] },
  or: {
    level: 'or',
    meaning: { kind: 'logic', rightWhen: false },
    recordedBy: recordingFunctions.or,
  },
  and: {
    level: 'and',
    meaning: { kind: 'logic', rightWhen: true },
    recordedBy: recordingFunctions.and,
  },
  '<': {
    level: 'comparison',
    meaning: order('less'),
    recordedBy: recordingFunctions.less,
  },
  '<=': {
    level: 'comparison',
    meaning: order('lessOrEqual'),
    recordedBy: recordingFunctions.lessOrEqual,
  },
  '>': {
    level: 'comparison',
    meaning: order('greater'),
    recordedBy: recordingFunctions.greater,
  },
  '>=': {
    level: 'comparison',
    meaning: order('greaterOrEqual'),
    recordedBy: recordingFunctions.greaterOrEqual,
  },
  '==': {
    level: 'comparison',
    meaning: { kind: 'equality', negated: false },
    recordedBy: recordingFunctions.equal,
  },
  '!=': {
    level: 'comparison',
    meaning: { kind: 'equality', negated: true },
    recordedBy: recordingFunctions.equal,
  },
  in: { level: 'comparison', meaning: membership(false) },
  'not in': { level: 'comparison', meaning: membership(true) },
  '|': { level: 'bitwiseOr', meaning: call(operatorFunctions.bitOr) },
  '^': { level: 'bitwiseXor', meaning: call(operatorFunctions.bitXor) },
  '&': { level: 'bitwiseAnd', meaning: call(operatorFunctions.bitAnd) },
  '<<': { level: 'shift', meaning: call(operatorFunctions.shiftLeft) },
  '>>': { level: 'shift', meaning: call(operatorFunctions.shiftRight) },
  '+': { level: 'additive', meaning: call(operatorFunctions.add) },
  '-': { level: 'additive', meaning: call(operatorFunctions.subtract) },
  '*': { level: 'multiplicative', meaning: call(operatorFunctions.multiply) },
  '/': { level: 'multiplicative', meaning: call(operatorFunctions.divide) },
  '%': { level: 'multiplicative', meaning: call(operatorFunctions.remainder) },
  '**': {
    level: 'power',
    associativity: 'right',
    meaning: call(operatorFunctions.power),
    refusesPrefixedLeft: true,
  },
} as const satisfies Record<string, BinaryOperatorEntry>;

export type BinaryOperator = keyof typeof binaryOperators;

/** A binary operator with the meaning `Kind`. */
export type BinaryOperatorOf<Kind extends BinaryMeaning['kind']> = {
  [Operator in BinaryOperator]: (typeof binaryOperators)[Operator]['meaning']['kind'] extends Kind
    ? Operator
    : never;
}[BinaryOperator];

/** What a prefix operator that builds a `Unary` node does: calls `function`, or negates a bool. */
type UnaryMeaning = ReturnType<typeof call> | { readonly kind: 'negation' };

/** Prefix operators that build a `Unary` node; `await`, `*` and `&` have nodes of their own. */
export const unaryOperators = {
  '-': { level: 'prefix', meaning: call(operatorFunctions.negate) },
  '~': { level: 'prefix', meaning: call(operatorFunctions.bitNot) },
  not: { level: 'not', meaning: { kind: 'negation' }, recordedBy: recordingFunctions.not },
} as const satisfies Record<
  string,
  {
    readonly level: PrecedenceLevel;
    readonly meaning: UnaryMeaning;
    readonly recordedBy?: RecordingFunction;
  }
>;

export type UnaryOperator = keyof typeof unaryOperators;

export function meaningOf(kind: string): BinaryMeaning['kind'] | undefined {
  return Object.hasOwn(binaryOperators, kind)
    ? binaryOperators[kind as BinaryOperator].meaning.kind
    : undefined;
}
