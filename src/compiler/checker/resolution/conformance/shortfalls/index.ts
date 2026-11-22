/**
 * What a type lacks to meet a struct constraint (§8.1), in words a diagnostic finishes ("it needs
 * …"). Each judgment is pure; whether a type meets a trait and which goals are active on the search
 * stack is the caller's to say (`Meets`, ../conformance.ts), so these rules sit beside conformance
 * without a cycle. Associated types' shortfalls are associated-types.ts'.
 *
 * Only a struct type meets a struct constraint: a struct declaration, not a shared or extern one,
 * or a shape. Each named entry needs its field, of exactly its type or meeting its constraints; the
 * others' entry holds for every field the constraint doesn't name. A concrete struct already active
 * on the search stack for the same struct constraint counts as meeting it (coinductive, §8.1). A
 * type known only per instantiation meets one when its own struct constraints imply it
 * (`entailed`). A meet meets one by the fields every instance fixes (`meetShortfall`).
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import { meetingEveryBoundAt, type UseSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { constraintSetText, structConstraintText } from '../../../types/parts/struct-constraint.ts';
import { constraintOn } from '../../../types/parts/substitution.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { rulesImply } from '../../../types/traits/common-entry-rules.ts';
import { fixedFieldTypeOf } from '../../../types/traits/fields/field-reads.ts';
import { structConstraintsOn } from '../../../types/traits/known-constraints.ts';
import { isStructType } from '../../../types/traits/struct-keys.ts';
import { isOpaque } from '../../../types/type/computed-types.ts';
import type { Constraint, MeetType, Type } from '../../../types/type/index.ts';
import { literalType } from '../../../types/type/primitives.ts';
import type {
  EntryRule,
  StructConstraintModel,
} from '../../../types/type/struct-constraint-model.ts';
import { keyedFieldType } from '../../../types/type/type-rules.ts';
import { askLaidOut, valueLayoutOf } from '../../../types/type/value-guarantees.ts';

/**
 * Whether `type` meets the trait `constraint` names, as the caller judges it (`../conformance.ts`),
 * with the goals active on the search stack (`enter`) and whether a search reached the depth bound
 * (`reportEndless`).
 */
export interface Meets {
  (type: Type, constraint: Constraint): boolean;
  /**
   * Runs `step` with `(type, goal)` marked active; returns `undefined` (no shortfall) when
   * `(type, goal)` is reached again while still active.
   */
  readonly enter: (
    type: Type,
    goal: Constraint | StructConstraintModel,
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
 * meet, which its parts only bound, by the fields every instance fixes (`meetShortfall`), since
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
  const layout = valueLayoutOf(type);
  if (layout.kind === 'bounded') {
    return meetShortfall(checker, { type, meet: layout.meet }, model, meets);
  }
  const target = layout.type;
  if (isOpaque(target)) {
    return opaqueShortfall(checker, { type, target }, model, meets);
  }
  if (!isStructType(target)) {
    return `${typeText(type)} is no struct type`;
  }
  return meets.enter(target, model, () => fieldsShortfall(checker, { type, target }, model, meets));
}

function fieldsShortfall(
  checker: CheckerContext,
  { type, target }: { readonly type: Type; readonly target: Type },
  model: StructConstraintModel,
  meets: Meets,
): string | undefined {
  const fields = checker.fieldsOf(target) ?? [];
  const named = namedShortfall(
    checker,
    {
      fieldType: (name) => fields.find((each) => each.name === name)?.type,
      absent: (name) => `${typeText(type)} has no field '${name}'`,
    },
    model,
    meets,
  );
  if (named !== undefined) {
    return named;
  }
  const { others } = model;
  if (others === undefined) {
    return undefined;
  }
  const names = new Set(model.named.map((entry) => entry.name));
  for (const field of fields.filter((each) => !names.has(each.name))) {
    const shortfall = ruleShortfall(checker, field, others, meets);
    if (shortfall !== undefined) {
      return shortfall;
    }
  }
  return undefined;
}

/**
 * What a meet lacks to meet `model`: a struct part or a struct constraint among its parts, and each
 * field `model` names fixed, every part naming it, with the type their meet gives
 * (`fixedFieldTypeOf`), the type an instance holds; a model constraining the other fields is
 * never met.
 */
function meetShortfall(
  checker: CheckerContext,
  { type, meet }: { readonly type: Type; readonly meet: MeetType },
  model: StructConstraintModel,
  meets: Meets,
): string | undefined {
  // Only a model naming no field needs it: one naming a field asks every part to give it.
  const holdsStruct = askLaidOut(
    meet,
    (part) => isStructType(part) || structConstraintsOn(checker, part).length > 0,
    (answers) => answers.some(Boolean),
  );
  if (!holdsStruct) {
    return `${typeText(type)} is no struct type`;
  }
  // Kept simple: a part whose constraints imply the entry would do, since a generic reaches no
  // field its constraint leaves unnamed.
  if (model.others !== undefined) {
    return `${typeText(type)}'s other fields aren't known to be ${ruleText(model.others)}`;
  }
  const fields: NamedFields = {
    fieldType: (name) => fixedFieldTypeOf(checker, meet, name),
    absent: (name) => `${typeText(type)} has no field '${name}' every part names`,
  };
  return meets.enter(meet, model, () => namedShortfall(checker, fields, model, meets));
}

/** A struct's named fields, for `namedShortfall`: each one's type, and how one absent is said. */
interface NamedFields {
  readonly fieldType: (name: string) => Type | undefined;
  readonly absent: (name: string) => string;
}

/** Why `fields` don't meet the entries `model` names, as `structShortfall` says. */
function namedShortfall(
  checker: CheckerContext,
  fields: NamedFields,
  model: StructConstraintModel,
  meets: Meets,
): string | undefined {
  for (const entry of model.named) {
    const type = fields.fieldType(entry.name);
    if (type === undefined) {
      return fields.absent(entry.name);
    }
    const shortfall = ruleShortfall(checker, { name: entry.name, type }, entry.rule, meets);
    if (shortfall !== undefined) {
      return shortfall;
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
  const unmet = rule.traits.find(
    (trait) => !meets(fieldType, constraintOn(trait, fieldType, rules)),
  );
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

/**
 * What a type known only per instantiation lacks to meet `model`, judged by what its own struct
 * constraints imply (`knownShortfall`).
 */
function opaqueShortfall(
  checker: CheckerContext,
  { type, target }: { readonly type: Type; readonly target: Type },
  model: StructConstraintModel,
  meets: Meets,
): string | undefined {
  const known = knownFields(structConstraintsOn(checker, target));
  if (known === undefined) {
    return `${typeText(type)} is no struct type`;
  }
  const field = (name: string) =>
    `field '${name}: ${typeText(keyedFieldType(checker.typeRules, target, literalType(name)))}'`;
  return knownShortfall(checker, model, meets, {
    known,
    absent: (name) => `${typeText(type)} has no field '${name}'`,
    field,
    others: `${typeText(type)}'s other fields`,
  });
}

/**
 * The fields a struct is known to have, for `knownShortfall`, and how it names what it finds: a
 * field `model` names that is absent, a field, the others.
 */
interface DescribedFields {
  readonly known: KnownFields;
  readonly absent: (name: string) => string;
  readonly field: (name: string) => string;
  readonly others: string;
}

/**
 * What a struct the fields `known` describe lacks to meet `model`: each field `model` names must be
 * one `known` names, with rules implying its entry's; and, when `model` constrains its other
 * fields, every field `known` names beyond `model`'s, and every field it leaves to its others'
 * entries, must meet that rule.
 */
function knownShortfall(
  checker: CheckerContext,
  model: StructConstraintModel,
  meets: Meets,
  { known, ...words }: DescribedFields,
): string | undefined {
  for (const entry of model.named) {
    const rules = known.named.get(entry.name);
    if (rules === undefined) {
      return words.absent(entry.name);
    }
    if (!entailed(checker, rules, entry.rule, meets)) {
      return `${words.field(entry.name)} isn't known to be ${ruleText(entry.rule)}`;
    }
  }
  const { others } = model;
  if (others === undefined) {
    return undefined;
  }
  const named = new Set(model.named.map((entry) => entry.name));
  for (const [name, rules] of known.named) {
    if (!(named.has(name) || entailed(checker, rules, others, meets))) {
      return `${words.field(name)} isn't known to be ${ruleText(others)}`;
    }
  }
  return entailed(checker, known.others, others, meets)
    ? undefined
    : `${words.others} aren't known to be ${ruleText(others)}`;
}

/**
 * What struct constraints, all met at once, say of a struct's fields: the rules each field one of
 * them names must meet, its entries' and the others' entries of those not naming it; and the rules
 * every field none of them names must meet, their others' entries, none for a field left open.
 */
interface KnownFields {
  readonly named: ReadonlyMap<string, readonly EntryRule[]>;
  readonly others: readonly EntryRule[];
}

/**
 * What `models` say of a struct's fields; undefined for none, which says it is no struct at all.
 */
function knownFields(models: readonly StructConstraintModel[]): KnownFields | undefined {
  if (models.length === 0) {
    return undefined;
  }
  const names = new Set(models.flatMap((model) => model.named.map((entry) => entry.name)));
  const named = new Map(
    [...names].map((name) => [
      name,
      models.flatMap((model) => {
        const rule = model.named.find((entry) => entry.name === name)?.rule ?? model.others;
        return rule === undefined ? [] : [rule];
      }),
    ]),
  );
  return { named, others: models.flatMap((model) => model.others ?? []) };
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
  const known = knownFields(given);
  return (
    known !== undefined &&
    knownShortfall(checker, needed, meets, {
      known,
      absent: (name) => name,
      field: (name) => name,
      others: '',
    }) === undefined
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
