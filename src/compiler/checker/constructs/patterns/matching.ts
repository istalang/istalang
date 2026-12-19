/**
 * Patterns that may fail to match (§11.3): a `match` case's and an `is`'s. The walk is shared with
 * targets (walk/index.ts), and checks what only these patterns have where it meets it
 * (walk/kinds/); this module declares what they bind and keeps what lowering reads of them.
 */

import type { Pattern, PatternPart } from '../../../syntax/patterns/index.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { PatternRecord } from '../../contexts/body/unit-records.ts';
import type { Pass, Passes, PassTable } from '../../contexts/passes/passes.ts';
import {
  type CheckedPattern,
  type FieldsPattern,
  namesBound,
} from '../../surface/patterns/checked-pattern.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';
import { unfolded } from '../../types/type/recursive-types.ts';
import { type WalkedPattern, walkPattern } from './walk/index.ts';
import { knownAs } from './walk/taking/parts.ts';

/**
 * The patterns of one body as checked: for lowering, and what tools read of a pattern being
 * written, the type each pattern and part was matched against and the fields a struct or call
 * pattern names.
 */
export class CheckedPatterns implements PatternRecord {
  readonly #patterns: PassTable<Pattern, CheckedPattern>;
  readonly #matched: PassTable<Pattern | PatternPart, Type>;
  readonly #fields: PassTable<FieldsPattern, readonly FieldMember[]>;

  constructor(passes: Passes) {
    this.#patterns = passes.table((checked, by) => by.pattern(checked));
    this.#matched = passes.table((type, by) => by.type(type));
    this.#fields = passes.table((fields, by) => fields.map(by.field));
  }

  record(pattern: Pattern, checked: CheckedPattern): void {
    this.#patterns.set(pattern, checked);
  }

  recordMatched(node: Pattern | PatternPart, type: Type): void {
    this.#matched.set(node, type);
  }

  recordFields(pattern: FieldsPattern, fields: readonly FieldMember[]): void {
    this.#fields.set(pattern, fields);
  }

  patternOf(pattern: Pattern, pass?: Pass): CheckedPattern | undefined {
    return this.#patterns.get(pattern, pass);
  }

  matchedTypeOf(node: Pattern | PatternPart, pass?: Pass): Type | undefined {
    return this.#matched.get(node, pass);
  }

  fieldsOf(pattern: FieldsPattern, pass?: Pass): readonly FieldMember[] | undefined {
    return this.#fields.get(pattern, pass);
  }
}

/** A pattern's subject: its type, what earlier cases left of it, and its type before narrowing. */
interface CheckedSubject {
  readonly subject: Type;
  readonly remaining?: Type | undefined;
  readonly declared?: Type | undefined;
}

/**
 * `pattern` walked against its subject as `checkPattern` walks it, declaring and recording nothing:
 * what a test built of no written pattern proves, as `==` against a variant with no fields (D16).
 */
export function walkedAgainst(
  context: BodyContext,
  pattern: Pattern,
  { subject, remaining = subject, declared }: CheckedSubject,
): WalkedPattern {
  const whole = knownAs([], unfolded(remaining), unfolded(subject));
  return walkPattern(context, pattern, { part: whole, declared });
}

/**
 * Checks `pattern` against a value of `subject`, declaring the names it binds, which a `match` case
 * binds of what earlier cases left of it (`remaining`, exhaustiveness/remaining.ts), its tests
 * still judged against `subject`; its shape is undefined when it acts as a guard for
 * exhaustiveness. A subject narrowing narrowed is `declared` as its type before (proposal 19),
 * which the type arguments a pattern writes of it are judged against.
 */
export function checkPattern(
  context: BodyContext,
  pattern: Pattern,
  checked: CheckedSubject,
): WalkedPattern {
  const walked = walkedAgainst(context, pattern, checked);
  for (const { name, type } of namesBound(walked)) {
    context.variables.declare(name, type);
  }
  context.patterns.record(pattern, walked);
  return walked;
}
