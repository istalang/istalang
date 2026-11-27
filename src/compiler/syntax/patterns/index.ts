/**
 * Pattern nodes (spec §11.3), used by `match` cases, `x is Pattern`, and the targets of a
 * declaration or loop (§4.5).
 *
 * A bare name (`Expired`, `Decision.Expired`, or `a` inside `(a, _)`) is a NamePattern whatever it
 * turns out to be. Whether it names a variant, a constant or a new binding is resolved by name
 * lookup, not by syntax. A name followed by `(` on its line is a call pattern; it and struct
 * patterns are in structs.ts, and how patterns read in readings.ts.
 */

import type { Literal } from '../expressions/literals/literals.ts';
import type { Unary } from '../expressions/operators/nodes.ts';
import type { Identifier, Invalid, Missing, NodeOf, QualifiedName } from '../tree/node.ts';
import type { AnyType } from '../types/constraints.ts';
import type { TypeNode } from '../types/index.ts';
import type {
  BindFieldPattern,
  CompareFieldPattern,
  NamedPatternArgument,
  NestedFieldPattern,
  OtherFieldsPattern,
  StructPattern,
  VariantCallPattern,
} from './structs.ts';

export type WildcardPattern = NodeOf<'WildcardPattern'>;

/**
 * `Expired`, `Decision.Expired`, `n`, or a generic type with its type arguments, which only a
 * pattern on a union may give (§11.3): `Entry<Settings, "region">`.
 */
export interface NamePattern extends NodeOf<'NamePattern'> {
  readonly path: QualifiedName;
  readonly typeArguments: readonly TypeNode[];
}

/** A literal, or a negative number written as `-` and a numeric literal. */
export interface LiteralPattern extends NodeOf<'LiteralPattern'> {
  readonly value: Literal | Unary;
}

interface TuplePattern extends NodeOf<'TuplePattern'> {
  readonly elements: readonly Pattern[];
}

interface ParenthesizedPattern extends NodeOf<'ParenthesizedPattern'> {
  readonly pattern: Pattern;
}

/** `A | B`: matches what any alternative matches (§11.3). */
export interface OrPattern extends NodeOf<'OrPattern'> {
  readonly alternatives: readonly Pattern[];
}

/** `[first, ...rest, last]`: an array of a length, its elements matched in order (§11.3). */
export interface ArrayPattern extends NodeOf<'ArrayPattern'> {
  readonly elements: readonly (Pattern | RestPattern)[];
}

/**
 * `...rest`: in an array pattern, the elements between those matched before and after it; last in
 * a struct pattern, a struct of the fields the pattern doesn't name; in a call pattern, a spread
 * into the variant's rest field, as a call's is (§5.3).
 */
export interface RestPattern extends NodeOf<'RestPattern'> {
  readonly target: Identifier | WildcardPattern;
}

/** `1..=5`, `..5`, `5..`: a value in a range of literals (§11.3). */
export interface RangePattern extends NodeOf<'RangePattern'> {
  readonly start: LiteralPattern | undefined;
  readonly isInclusive: boolean;
  readonly end: LiteralPattern | undefined;
}

/**
 * `any(X)`: a value whose type meets `X` (§11.3), as the type `any(X)` holds it; only the
 * call-like form, since a bare `any` in a pattern is a name that binds.
 */
interface AnyPattern extends NodeOf<'AnyPattern'> {
  readonly type: AnyType;
}

/** `Pattern as name`: binds the whole matched value. */
export interface AsPattern extends NodeOf<'AsPattern'> {
  readonly pattern: Pattern;
  readonly name: Identifier;
}

export type Pattern =
  | WildcardPattern
  | NamePattern
  | LiteralPattern
  | TuplePattern
  | ParenthesizedPattern
  | StructPattern
  | VariantCallPattern
  | AnyPattern
  | AsPattern
  | OrPattern
  | ArrayPattern
  | RangePattern
  | Missing
  | Invalid;

/** Nodes that occur only as parts of a pattern. */
export type PatternPart =
  | BindFieldPattern
  | CompareFieldPattern
  | NestedFieldPattern
  | RestPattern
  | NamedPatternArgument
  | OtherFieldsPattern;
