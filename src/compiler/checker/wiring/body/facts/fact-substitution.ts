/**
 * Settling and instantiation rewrite the same slots on checked facts. A declaration keeps its
 * written recursive root, while an expression slot can require the unfolded value. Field reads,
 * conversion steps, member sets and narrowed bindings require their own semantic projection.
 */

import type { FactSlots } from '../../../contexts/body/record-settling.ts';
import type { InstantiationReads } from '../../../surface/body/checked-body.ts';
import type { AssignedPart, FitStep } from '../../../surface/body/checked-fit.ts';
import { isKeyedFit } from '../../../surface/body/checked-fit.ts';
import type { CheckedFunction } from '../../../surface/body/checked-function.ts';
import type { FieldRead } from '../../../surface/fields/checked-field.ts';
import type { CheckedPattern, TargetBinding } from '../../../surface/patterns/checked-pattern.ts';
import type { PartStep, StructStep, TargetStep } from '../../../surface/patterns/checked-steps.ts';
import type { PatternTest } from '../../../surface/patterns/checked-tests.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import {
  type Substitution,
  substitute,
  substituteAny,
  substituteKept,
  substituteTraitBound,
} from '../../../types/parts/substitution.ts';
import { keyedFieldRead, namedFieldRead } from '../../../types/traits/fields/field-reads.ts';
import { withFieldType } from '../../../types/type/fields/field-projections.ts';
import {
  type AnyType,
  type FunctionType,
  membersOf,
  type TraitBound,
  type Type,
} from '../../../types/type/index.ts';
import { unfolded } from '../../../types/type/recursive-types.ts';
import type { TypeRules } from '../../../types/type/type-rules.ts';

/** A fact's declared types and the two forms whose outer constructors the slot promises. */
export interface FactSubstitution {
  readonly type: (type: Type) => Type;
  readonly any: (type: AnyType) => AnyType;
  readonly functionType: (type: FunctionType) => FunctionType;
  readonly traitBound: (traitBound: TraitBound) => TraitBound;
}

/** The outer form of a function or an `any` survives both substitution and layout erasure. */
export function factSubstitution(
  substitution: Substitution,
  rules: TypeRules,
  layout: (type: Type) => Type,
): FactSubstitution {
  return {
    type: (type) => layout(substitute(type, substitution, rules)),
    any: (type) => layout(substituteAny(type, substitution, rules)) as AnyType,
    functionType: (type) => layout(substituteKept(type, substitution, rules)) as FunctionType,
    traitBound: (traitBound) => {
      const applied = substituteTraitBound(traitBound, substitution, rules);
      return { ...applied, arguments: applied.arguments.map(layout) };
    },
  };
}

/** One interpretation per record, parameterized by its expression and declaration type readers. */
export function mapFactSlots(
  checker: InstantiationReads,
  substituted: FactSubstitution,
  expression: (type: Type) => Type,
  fits: (step: FitStep) => readonly FitStep[],
): FactSlots {
  return {
    field: (field) => withFieldType(field, expression(field.type)),
    fieldRead: (read) => mappedRead(checker, read, expression, substituted),
    target: (binding) => mappedTarget(binding, substituted),
    assigned: (part) => mappedPart(part, substituted, fits),
    function: (checked) => mappedFunction(checked, substituted),
    pattern: (checked) => mappedPattern(checked, substituted),
    iteration: (form) => ({ ...form, item: expression(form.item) }),
    chain: (link) => ({ base: expression(link.base), carried: expression(link.carried) }),
  };
}

/**
 * A part an assignment writes, its path and type substituted, each conversion it records taking the
 * steps `fits` gives it.
 */
function mappedPart(
  part: AssignedPart,
  substituted: FactSubstitution,
  fits: (step: FitStep) => readonly FitStep[],
): AssignedPart {
  const path = mappedTargetPath(part.path, substituted);
  const type = substituted.type(part.type);
  return isKeyedFit(part.fits)
    ? { ...part, path, type, fits: { ...part.fits, fields: part.fits.fields.flatMap(fits) } }
    : { ...part, path, type, fits: part.fits.flatMap(fits) };
}

/** A lambda or local function of the body with every type it records substituted. */
function mappedFunction(checked: CheckedFunction, substituted: FactSubstitution): CheckedFunction {
  const concrete = substituted.type;
  return {
    type: substituted.functionType(checked.type),
    result: concrete(checked.result),
    parameters: checked.parameters.map((parameter) => ({
      ...parameter,
      type: concrete(parameter.type),
    })),
    context: checked.context && { ...checked.context, type: concrete(checked.context.type) },
    captures: checked.captures.map((captured) => ({ ...captured, type: concrete(captured.type) })),
  };
}

/** What a target binds, as one instantiation sees it: its type and its path's types substituted. */
function mappedTarget(binding: TargetBinding, substituted: FactSubstitution): TargetBinding {
  return {
    ...binding,
    type: substituted.type(binding.type),
    path: mappedTargetPath(binding.path, substituted),
  };
}

/**
 * A target's or an assignment's path as one instantiation sees it: its struct steps' types
 * substituted.
 */
function mappedTargetPath(
  path: readonly TargetStep[],
  substituted: FactSubstitution,
): readonly TargetStep[] {
  return path.map((step) =>
    typeof step === 'number' ? step : mappedStructStep(step, substituted),
  );
}

/**
 * `checked` with every type it records substituted, in its or-patterns' alternatives too. Each test
 * and step kind is listed, so a kind that comes to carry a type can't pass through unsubstituted.
 *
 * A union a member test tests may collapse (§8.1): `T | Int` with `T = Int` is `Int`. Its value is
 * then the member's own value, with no variant around it: the `member` step into it carries the
 * union, substituted here, so whoever reads the path sees the collapse, and a name narrowed from
 * it reads the value as it is.
 */
function mappedPattern(checked: CheckedPattern, substituted: FactSubstitution): CheckedPattern {
  const concrete = substituted.type;
  const path = (steps: readonly PartStep[]) => steps.map((step) => mappedStep(step, substituted));
  const mappedTest = (patternTest: PatternTest): PatternTest => {
    switch (patternTest.kind) {
      case 'downcast':
        return {
          ...patternTest,
          path: path(patternTest.path),
          from: substituted.any(patternTest.from),
          to: concrete(patternTest.to),
        };
      case 'member':
        return {
          ...patternTest,
          path: path(patternTest.path),
          union: unfolded(concrete(patternTest.union)),
          members: patternTest.members.flatMap((member) => membersOf(concrete(member))),
        };
      case 'or':
        return {
          ...patternTest,
          alternatives: patternTest.alternatives.map((each) => mappedPattern(each, substituted)),
        };
      case 'variant':
      case 'equal':
      case 'compare':
        return { ...patternTest, path: path(patternTest.path) };
      case 'never':
        return patternTest;
      default: {
        const unhandled: never = patternTest;
        return unhandled;
      }
    }
  };
  return {
    tests: checked.tests.map(mappedTest),
    bindings: checked.bindings.map(({ own, ...binding }) => {
      const type = concrete(binding.type);
      const from = own === undefined ? undefined : concrete(own);
      return {
        ...binding,
        path: path(binding.path),
        type,
        own: from === undefined || sameNormalForm(from, type) ? undefined : from,
      };
    }),
  };
}

/** `step` with the type it carries substituted. */
function mappedStep(step: PartStep, substituted: FactSubstitution): PartStep {
  if (typeof step === 'number') {
    return step;
  }
  switch (step.kind) {
    case 'member':
      return {
        kind: 'member',
        union: unfolded(substituted.type(step.union)),
        member: substituted.type(step.member),
      };
    case 'field':
    case 'fieldRest':
      return mappedStructStep(step, substituted);
    case 'variantField':
      return { ...step, type: substituted.type(step.type) };
    case 'downcast':
      return { ...step, to: substituted.type(step.to) };
    case 'length':
    case 'item':
    case 'rest':
      return step;
    default: {
      const unhandled: never = step;
      return unhandled;
    }
  }
}

/** A struct step with the types it carries substituted: an instantiation decides what they are. */
function mappedStructStep(step: StructStep, substituted: FactSubstitution): StructStep {
  const concrete = substituted.type;
  return step.kind === 'field'
    ? { ...step, of: concrete(step.of) }
    : { kind: 'fieldRest', from: concrete(step.from), to: concrete(step.to) };
}

/**
 * `read` as an instantiation reaches it, each type it reads through made `concrete`, a required
 * field's trait bound substituted alike.
 */
function mappedRead(
  checker: Pick<InstantiationReads, 'fieldNamed' | 'fieldNamesOf' | 'typeRules'>,
  read: FieldRead,
  concrete: (type: Type) => Type,
  substituted: FactSubstitution,
): FieldRead {
  switch (read.kind) {
    case 'position':
      return { ...read, on: concrete(read.on) };
    case 'variant':
      return { ...read, on: concrete(read.on) };
    case 'required': {
      const traitBound = substituted.traitBound(read.required.traitBound);
      return { ...read, on: concrete(read.on), required: { ...read.required, traitBound } };
    }
    case 'named':
      return namedFieldRead(checker, concrete(read.on), read.name);
    case 'keyed':
      return keyedFieldRead(checker, concrete(read.on), concrete(read.key));
    default: {
      const unhandled: never = read;
      return unhandled;
    }
  }
}
