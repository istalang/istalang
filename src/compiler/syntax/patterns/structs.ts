/**
 * Struct and variant-call pattern nodes. Each item inside a struct pattern's braces tests one
 * field, by name only. A call pattern keeps its arguments as written: which field each one takes
 * is the checker's to bind, as for a call.
 */

import type { Expression } from '../expressions/index.ts';
import type { ComparisonOperator } from '../expressions/operators/comparisons.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import type { NamedType } from '../types/index.ts';
import type { Pattern, RestPattern } from './index.ts';

/**
 * `Point{x}`, `m.Verdict{ok == false}`, or `struct{…}` when `type` is undefined; `...rest`, its
 * last item, binds a struct of the fields no item names (§11.3), so it is held apart from them. A
 * variant is taken apart by a call pattern; braces after a variant's name are refused by checking.
 */
export interface StructPattern extends NodeOf<'StructPattern'> {
  readonly type: NamedType | undefined;
  /**
   * Whether it was written `{…}`, a parameter's short form of `struct{…}` (§6.1): the same
   * pattern, its spelling kept for the formatter, as an import's parentheses are.
   */
  readonly isShort: boolean;
  readonly fields: readonly (
    | BindFieldPattern
    | CompareFieldPattern
    | NestedFieldPattern
    | Invalid
  )[];
  readonly rest: RestPattern | undefined;
}

/**
 * `Ok(v)`, `Rejected(by: "legal")`, `Group(title, ...children)`, `Group(title, ...)`: a variant
 * taken apart as a call builds it (§5.3), each argument matching the field it binds to.
 */
export interface VariantCallPattern extends NodeOf<'VariantCallPattern'> {
  readonly callee: NamedType;
  readonly arguments: readonly PatternArgument[];
}

/** What a call pattern's parentheses hold, in the order written. */
export type PatternArgument = Pattern | RestPattern | NamedPatternArgument | OtherFieldsPattern;

/** `by: "legal"` in a call pattern: the field of its name, matched against `pattern`. */
export interface NamedPatternArgument extends NodeOf<'NamedPatternArgument'> {
  readonly name: Identifier;
  readonly pattern: Pattern;
}

/** `...`, last in a call pattern: the fields no argument gives, matching anything (§11.3). */
export type OtherFieldsPattern = NodeOf<'OtherFieldsPattern'>;

/** `by` binds the field to a variable of the same name; `reason as why` renames it. */
export interface BindFieldPattern extends NodeOf<'BindFieldPattern'> {
  readonly field: Identifier;
  readonly alias: Identifier | undefined;
}

/** `ok == false`, `amount > 1000`. */
export interface CompareFieldPattern extends NodeOf<'CompareFieldPattern'> {
  readonly field: Identifier;
  readonly operator: ComparisonOperator;
  readonly value: Expression;
}

/** `value is Verdict{…}`. */
export interface NestedFieldPattern extends NodeOf<'NestedFieldPattern'> {
  readonly field: Identifier;
  readonly pattern: Pattern;
}
