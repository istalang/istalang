/**
 * What a type lacks to meet a shape (§8.1), in words a diagnostic finishes ("it needs
 * …"). Each judgment is pure; whether a type meets a trait and which goals are active on the search
 * stack is the caller's to say (`Meets`, ../conformance.ts), so these rules sit beside conformance
 * without a cycle. Associated types' shortfalls are associated-types.ts'.
 *
 * Only a struct type meets a struct constraint: a struct declaration, not a shared or extern one,
 * or an anonymous struct. Each named entry needs its field, of exactly its type or meeting its
 * constraints; the others' entry holds for every field the constraint doesn't name. A concrete
 * struct already active on the search stack for the same struct constraint counts as meeting it
 * (coinductive, §8.1). A type known only per instantiation meets one when its own shape
 * implies it (`constraintShortfall`). A meet meets one by the fields every instance fixes
 * (`fixedFieldTypeOf`).
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { meetingEveryBoundAt, type UseSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { entryOf, guaranteedBy, isMistaken } from '../../../types/conditions/reading/guarantees.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { constraintOn } from '../../../types/parts/substitution.ts';
import { conditionText, shapeText } from '../../../types/text/condition-text.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { conditionMeetsTrait, knownShapeOf } from '../../../types/traits/conditions/known.ts';
import { isSimpleKindBound } from '../../../types/traits/derived/data-kind.ts';
import { fixedFieldTypeOf } from '../../../types/traits/fields/field-reads.ts';
import { recordRowOfPart } from '../../../types/traits/fields/field-types.ts';
import { isStructType } from '../../../types/traits/fields/struct-keys.ts';
import { isOpaque } from '../../../types/type/computed-types.ts';
import type { Condition, Shape } from '../../../types/type/conditions.ts';
import type { FieldMember, TraitBound, Type } from '../../../types/type/index.ts';
import { literalType } from '../../../types/type/literals.ts';
import { keyedFieldType } from '../../../types/type/type-rules.ts';
import { askLaidOut, valueLayoutOf } from '../../../types/type/value-guarantees.ts';

/**
 * Whether `type` meets the trait `constraint` names, as the caller judges it (`../conformance.ts`),
 * with the goals active on the search stack (`enter`) and whether a search reached the depth bound
 * (`reportEndless`).
 */
export interface Meets {
  (type: Type, constraint: TraitBound): boolean;
  /**
   * Runs `step` with `(type, goal)` marked active; returns `undefined` (no shortfall) when
   * `(type, goal)` is reached again while still active.
   */
  readonly enter: (
    type: Type,
    goal: TraitBound | Shape,
    step: () => string | undefined,
  ) => string | undefined;
  /**
   * Whether a trait search reached the depth bound (5114), reporting it at the root use site when
   * so.
   */
  readonly reportEndless: () => boolean;
}

/**
 * Why `type` doesn't meet `shape`, as a clause leading the diagnostic (the field and what it
 * doesn't meet, §8.1); undefined when it meets it. Traits an entry asks for are met as `meets`
 * says, with `(type, shape)` active on the stack while its fields are checked. It is judged on the
 * type a value of it exactly is (`valueLayoutOf`), a difference as its left side; a meet, which its
 * parts only bound, by the fields every instance fixes (`fixedFieldTypeOf`), since meeting the
 * shape lets a generic write the fields it names: `T & U`, both `struct { a: Int }`, meets
 * `struct { a: Int }`, and `T & { a: 1 }` doesn't.
 */
export function structShortfall(
  checker: CheckerContext,
  type: Type,
  shape: Shape,
  meets: Meets,
): string | undefined {
  if (type.kind === 'error') {
    return undefined;
  }
  const noStruct = () => `${typeText(type)} is no struct type`;
  const known = (
    owner: Type,
    field: (name: string) => Type | undefined,
    absent: (name: string) => string,
    entries?: () => readonly FieldMember[],
  ) =>
    meets.enter(owner, shape, () =>
      checkEntries(shape, {
        field,
        entries: entries && (() => entries().map((member) => [member.name, member.type] as const)),
        check: (name, value, condition) =>
          value === undefined
            ? absent(name)
            : entryShortfall(checker, { name, type: value }, condition, meets),
      }),
    );
  const missing = (name: string) => `${typeText(type)} has no field '${name}'`;
  const layout = valueLayoutOf(type);
  if (layout.kind === 'bounded') {
    const { meet } = layout;
    const holdsStruct = askLaidOut(
      meet,
      (part) => isStructType(part) || knownShapeOf(checker, part) !== undefined,
      (parts) => parts.some(Boolean),
    );
    if (!holdsStruct) {
      return noStruct();
    }
    if (shape.others !== undefined) {
      return `${typeText(type)}'s other fields aren't known to be ${entryWords(checker, shape.others)}`;
    }
    return known(
      meet,
      (name) => fixedFieldTypeOf(checker, meet, name),
      (name) => `${missing(name)} every part names`,
    );
  }
  const target = layout.type;
  if (isOpaque(target)) {
    const given = knownShapeOf(checker, target);
    return given === undefined
      ? noStruct()
      : shapeShortfall(checker, given, shape, meets)?.(type, target);
  }
  const row = recordRowOfPart(checker, target);
  return row?.kind === 'closed'
    ? known(target, (name) => row.at(literalType(name))?.type, missing, row.entries)
    : noStruct();
}

interface RowChecks<Evidence, Failure> {
  readonly field: (name: string) => Evidence | undefined;
  readonly entries?: (() => Iterable<readonly [name: string, evidence: Evidence]>) | undefined;
  readonly check: (
    name: string,
    evidence: Evidence | undefined,
    condition: Condition,
  ) => Failure | undefined;
}

/** Wildcards inspect each field occurrence, including duplicate names during error recovery. */
function checkEntries<Evidence, Failure>(
  shape: Shape,
  row: RowChecks<Evidence, Failure>,
): Failure | undefined {
  for (const { field, condition } of shape.entries) {
    const why = row.check(field, row.field(field), condition);
    if (why !== undefined) {
      return why;
    }
  }
  if (shape.others !== undefined) {
    const required = new Set(shape.entries.map((entry) => entry.field));
    for (const [name, evidence] of row.entries?.() ?? []) {
      if (!required.has(name)) {
        const why = row.check(name, evidence, shape.others);
        if (why !== undefined) {
          return why;
        }
      }
    }
  }
  return undefined;
}

/** Why a field, by its name and type, doesn't meet its entry's `condition`. */
function entryShortfall(
  checker: CheckerContext,
  { name, type: fieldType }: { readonly name: string; readonly type: Type },
  condition: Condition,
  meets: Meets,
): string | undefined {
  const field = () => `field '${name}: ${typeText(fieldType)}'`;
  const { exactly, traits, shape } = guaranteedBy(condition);
  if (exactly !== undefined) {
    return sameNormalForm(fieldType, exactly) ? undefined : `${field()} isn't ${typeText(exactly)}`;
  }
  const rules = checker.typeRules;
  const unmet = traits.find((trait) => !meets(fieldType, constraintOn(trait, fieldType, rules)));
  if (unmet !== undefined) {
    return `${field()} doesn't meet ${unmet.trait.name.text}`;
  }
  const shortfall = shape && structShortfall(checker, fieldType, shape, meets);
  return shortfall === undefined ? undefined : `in ${field()}, ${shortfall}`;
}

/** Only a reported shortfall reads the field's type to describe it; nested entailment needs its verdict alone. */
type ExplainShortfall = (subject: Type, target: Type) => string;

/**
 * What a type known to store `given` lacks to meet `needed`: a field `needed` names that `given`
 * doesn't, or a field whose entry in `given` doesn't imply its entry in `needed` (`entailed`).
 */
function shapeShortfall(
  checker: CheckerContext,
  given: Shape,
  needed: Shape,
  meets: Meets,
): ExplainShortfall | undefined {
  const field = (name: string) =>
    entryOf(given, name) ?? (isMistaken(given) ? given.others : undefined);
  const why = checkEntries<Condition, ExplainShortfall>(needed, {
    field,
    entries: () => given.entries.map(({ field: name, condition }) => [name, condition] as const),
    check: (name, condition, asked) => {
      if (condition === undefined) {
        return (subject) => `${typeText(subject)} has no field '${name}'`;
      }
      if (entailed(checker, condition, asked, meets)) {
        return;
      }
      return (_, target) => {
        const value = keyedFieldType(checker.typeRules, target, literalType(name));
        return `field '${name}: ${typeText(value)}' isn't known to be ${entryWords(checker, asked)}`;
      };
    },
  });
  const { others } = needed;
  return why === undefined &&
    others !== undefined &&
    !(given.others !== undefined && entailed(checker, given.others, others, meets))
    ? (subject) =>
        `${typeText(subject)}'s other fields aren't known to be ${entryWords(checker, others)}`
    : why;
}

/** What an entry's condition asks, as a message says it: what was written, not the kind added. */
function entryWords(checker: CheckerContext, condition: Condition): string {
  const { exactly } = guaranteedBy(condition);
  return exactly === undefined
    ? conditionText(condition, (bound) => isSimpleKindBound(checker, bound))
    : typeText(exactly);
}

/**
 * Whether every field meeting `given` meets `needed` too: an exact type in it decides it, as that
 * type meets `needed` or not; otherwise `needed` can't ask an exact type, each trait it asks is one
 * `given` implies (`conditionMeetsTrait`), and the shape it asks is implied by `given`'s.
 */
function entailed(
  checker: CheckerContext,
  given: Condition,
  needed: Condition,
  meets: Meets,
): boolean {
  const known = guaranteedBy(given);
  if (known.exactly !== undefined) {
    return entryShortfall(checker, { name: '_', type: known.exactly }, needed, meets) === undefined;
  }
  const asked = guaranteedBy(needed);
  if (asked.exactly !== undefined) {
    return false;
  }
  return (
    asked.traits.every((trait) => conditionMeetsTrait(checker, given, trait, meets)) &&
    (asked.shape === undefined ||
      (known.shape !== undefined &&
        shapeShortfall(checker, known.shape, asked.shape, meets) === undefined))
  );
}

/**
 * Whether `argument` meets `shape`, as a type parameter `site` takes as meeting every bound does,
 * reporting at `site` what it lacks.
 */
export function meetsShape(site: UseSite, argument: Type, shape: Shape, meets: Meets): boolean {
  if (meetingEveryBoundAt(site, argument) !== undefined) {
    return true;
  }
  const shortfall = structShortfall(site.checker, argument, shape, meets);
  if (shortfall === undefined) {
    return true;
  }
  if (!meets.reportEndless()) {
    const asked = shapeText(shape, (bound) => isSimpleKindBound(site.checker, bound));
    site.report((at) =>
      checkerDiagnostics.unmetStructConstraint(at, shortfall, typeText(argument), asked),
    );
  }
  return false;
}
