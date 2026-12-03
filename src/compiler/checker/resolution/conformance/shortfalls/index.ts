/**
 * What a type lacks to meet a struct constraint (§8.1), in words a diagnostic finishes ("it needs
 * …"). Each judgment is pure; whether a type meets a trait and which goals are active on the search
 * stack is the caller's to say (`Meets`, ../conformance.ts), so these rules sit beside conformance
 * without a cycle. Associated types' shortfalls are associated-types.ts'.
 *
 * Only a struct type meets a struct constraint: a struct declaration, not a shared or extern one,
 * or an anonymous struct. Each named entry needs its field, of exactly its type or meeting its
 * constraints; the others' entry holds for every field the constraint doesn't name. A concrete
 * struct already active on the search stack for the same struct constraint counts as meeting it
 * (coinductive, §8.1). A type known only per instantiation meets one when its own struct
 * constraints imply it (`constraintShortfall`). A meet meets one by the fields every instance fixes
 * (`fixedFieldTypeOf`).
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { meetingEveryBoundAt, type UseSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { constraintSetText, structConstraintText } from '../../../types/parts/struct-constraint.ts';
import { constraintOn } from '../../../types/parts/substitution.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { rulesImply } from '../../../types/traits/fields/common-entry-rules.ts';
import { FieldBounds } from '../../../types/traits/fields/field-bounds.ts';
import { fixedFieldTypeOf } from '../../../types/traits/fields/field-reads.ts';
import { recordRowOfPart } from '../../../types/traits/fields/field-types.ts';
import { isStructType } from '../../../types/traits/fields/struct-keys.ts';
import { fieldBoundsOf } from '../../../types/traits/known-constraints.ts';
import { isOpaque } from '../../../types/type/computed-types.ts';
import type {
  EntryRule,
  StructConstraintModel,
} from '../../../types/type/fields/struct-constraint-model.ts';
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
    goal: TraitBound | StructConstraintModel,
    step: () => string | undefined,
  ) => string | undefined;
  /**
   * Whether a trait search reached the depth bound (5114), reporting it at the root use site when
   * so.
   */
  readonly reportEndless: () => boolean;
}

/**
 * Why `type` doesn't meet the struct constraint `model`, as a clause leading the diagnostic (the
 * field and what it doesn't meet, §8.1); undefined when it meets it. Traits an entry asks for are
 * met as `meets` says, with `(type, model)` active on the stack while its fields are checked. It is
 * judged on the type a value of it exactly is (`valueLayoutOf`), a difference as its left side; a
 * meet, which its parts only bound, by the fields every instance fixes (`fixedFieldTypeOf`), since
 * meeting the constraint lets a generic write the fields it names: `T & U`, both
 * `struct { a: Int }`, meets `struct { a: Int }`, and `T & { a: 1 }` doesn't.
 */
export function structShortfall(
  checker: CheckerContext,
  type: Type,
  model: StructConstraintModel,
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
    meets.enter(owner, model, () =>
      checkEntries(model, {
        field,
        entries: entries && (() => entries().map((member) => [member.name, member.type] as const)),
        check: (name, value, rule) =>
          value === undefined
            ? absent(name)
            : ruleShortfall(checker, { name, type: value }, rule, meets),
      }),
    );
  const missing = (name: string) => `${typeText(type)} has no field '${name}'`;
  const layout = valueLayoutOf(type);
  if (layout.kind === 'bounded') {
    const { meet } = layout;
    const holdsStruct = askLaidOut(
      meet,
      (part) => isStructType(part) || fieldBoundsOf(checker, part) !== undefined,
      (parts) => parts.some(Boolean),
    );
    if (!holdsStruct) {
      return noStruct();
    }
    if (model.others !== undefined) {
      return `${typeText(type)}'s other fields aren't known to be ${ruleText(model.others)}`;
    }
    return known(
      meet,
      (name) => fixedFieldTypeOf(checker, meet, name),
      (name) => `${missing(name)} every part names`,
    );
  }
  const target = layout.type;
  if (isOpaque(target)) {
    const bounds = fieldBoundsOf(checker, target);
    return bounds === undefined
      ? noStruct()
      : constraintShortfall(checker, bounds, model, meets)?.(type, target);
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
    rule: EntryRule,
  ) => Failure | undefined;
}

/** Wildcards inspect each field occurrence, including duplicate names during error recovery. */
function checkEntries<Evidence, Failure>(
  model: StructConstraintModel,
  row: RowChecks<Evidence, Failure>,
): Failure | undefined {
  for (const { name, rule } of model.named) {
    const why = row.check(name, row.field(name), rule);
    if (why !== undefined) {
      return why;
    }
  }
  if (model.others !== undefined) {
    const required = new Set(model.named.map((entry) => entry.name));
    for (const [name, evidence] of row.entries?.() ?? []) {
      if (!required.has(name)) {
        const why = row.check(name, evidence, model.others);
        if (why !== undefined) {
          return why;
        }
      }
    }
  }
  return undefined;
}

/** Why a field, by its name and type, doesn't meet an entry's `rule`, as `structShortfall` says. */
function ruleShortfall(
  checker: CheckerContext,
  { name, type: fieldType }: { readonly name: string; readonly type: Type },
  rule: EntryRule,
  meets: Meets,
): string | undefined {
  const field = () => `field '${name}: ${typeText(fieldType)}'`;
  if (rule.kind === 'type') {
    return sameNormalForm(fieldType, rule.type)
      ? undefined
      : `${field()} isn't ${typeText(rule.type)}`;
  }
  const rules = checker.typeRules;
  const unmet = checker
    .entryTraitsOf(rule)
    .find((trait) => !meets(fieldType, constraintOn(trait, fieldType, rules)));
  if (unmet !== undefined) {
    return `${field()} doesn't meet ${unmet.trait.name.text}`;
  }
  for (const struct of rule.structs) {
    const shortfall = structShortfall(checker, fieldType, struct, meets);
    if (shortfall !== undefined) {
      return `in ${field()}, ${shortfall}`;
    }
  }
  return undefined;
}

/** Only a reported shortfall reads the field's type to describe it; nested entailment needs its verdict alone. */
type ExplainShortfall = (subject: Type, target: Type) => string;

function constraintShortfall(
  checker: CheckerContext,
  row: FieldBounds,
  model: StructConstraintModel,
  meets: Meets,
): ExplainShortfall | undefined {
  const field = (name: string) => row.field(name)?.applicable;
  const why = checkEntries<readonly EntryRule[], ExplainShortfall>(model, {
    field,
    entries: () => row.names.map((name) => [name, field(name) ?? []] as const),
    check: (name, rules, rule) => {
      if (rules === undefined) {
        return (subject) => `${typeText(subject)} has no field '${name}'`;
      }
      if (entailed(checker, rules, rule, meets)) {
        return;
      }
      return (_, target) => {
        const value = keyedFieldType(checker.typeRules, target, literalType(name));
        return `field '${name}: ${typeText(value)}' isn't known to be ${ruleText(rule)}`;
      };
    },
  });
  const { others } = model;
  return why === undefined && others !== undefined && !entailed(checker, row.others, others, meets)
    ? (subject) => `${typeText(subject)}'s other fields aren't known to be ${ruleText(others)}`
    : why;
}

/** What an entry's rule asks, as a message says it. */
function ruleText(rule: EntryRule): string {
  return rule.kind === 'type' ? typeText(rule.type) : constraintSetText(rule);
}

/**
 * Whether every field meeting all of `given` meets `needed` too: an exact type among them decides
 * it, as that type meets `needed` or not; otherwise `needed` can't ask an exact type, each trait it
 * asks is one they imply (`rulesImply`), and each struct constraint it asks is implied
 * by theirs, all met at once.
 */
function entailed(
  checker: CheckerContext,
  given: readonly EntryRule[],
  needed: EntryRule,
  meets: Meets,
): boolean {
  const exact = given.find((rule) => rule.kind === 'type');
  if (exact !== undefined) {
    return ruleShortfall(checker, { name: '_', type: exact.type }, needed, meets) === undefined;
  }
  if (needed.kind === 'type') {
    return false;
  }
  const structs = given.flatMap((rule) => (rule.kind === 'meets' ? rule.structs : []));
  return (
    needed.traits.every((trait) => rulesImply(checker, given, trait, meets)) &&
    needed.structs.every((struct) => structEntailed(checker, structs, struct, meets))
  );
}

/** Whether every struct meeting all of `given` meets `needed`. */
function structEntailed(
  checker: CheckerContext,
  given: readonly StructConstraintModel[],
  needed: StructConstraintModel,
  meets: Meets,
): boolean {
  return (
    given.length > 0 &&
    constraintShortfall(checker, new FieldBounds(given), needed, meets) === undefined
  );
}

/**
 * Whether `argument` meets the struct constraint `model`, as a type parameter `site` takes as
 * meeting every bound does, reporting at `site` what it lacks.
 */
export function meetsStructModel(
  site: UseSite,
  argument: Type,
  model: StructConstraintModel,
  meets: Meets,
): boolean {
  if (meetingEveryBoundAt(site, argument) !== undefined) {
    return true;
  }
  const shortfall = structShortfall(site.checker, argument, model, meets);
  if (shortfall === undefined) {
    return true;
  }
  if (!meets.reportEndless()) {
    const constraint = structConstraintText(model);
    site.report((at) =>
      checkerDiagnostics.unmetStructConstraint(at, shortfall, typeText(argument), constraint),
    );
  }
  return false;
}
