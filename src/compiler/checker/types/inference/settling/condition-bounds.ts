/**
 * What a call's variables take from the conditions of the parameters they stand for (proposal 22,
 * Rule 4), beside the bounds matching finds:
 *
 * - A parameter's `within U` bounds its variable above by `U`, and `exactly U` gives it `U` as its
 *   equality: its own bounds. A trait or a shape adds none.
 * - One naming another of the call's parameters relates the two in the bound store as a function
 *   type's parameter relates them (§8.1, `relatedByConditions`): `T within U` puts `T` below `U`, so
 *   `U` takes what `T` is given and `T` what bounds `U`; `exactly` relates them both ways.
 * - A shape's entry relating its field to another parameter bounds that one by the field's type,
 *   read once the subject settles: `S: { value: V }` gives `V` the lower bound `S["value"]`, and
 *   `value: exactly V` the equality. An entry relating its field to a type holding a parameter
 *   deeper (`value: Array<V>`) bounds nothing; the call's conditions judge it once settled.
 *
 * Settling reads the own and entry bounds beside those matching found (`BoundSource`,
 * ../system-reading.ts): they never refuse an argument, as the conditions they come from are judged
 * once the call is settled; a parameter's own settle it only beside some other bound
 * (`discounted`), so a call giving nothing still asks for its type arguments; and settling sets them
 * aside where they disagree with what the call gives (settling/settle.ts).
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { guaranteedBy } from '../../conditions/reading/guarantees.ts';
import { type OpenKey, type ParameterKey, parameterType, type Type } from '../../type/index.ts';
import { literalType } from '../../type/literals.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import {
  asLower,
  type Bound,
  type BoundSource,
  type LowerBound,
  noBounds,
  type VariableBounds,
} from '../variable-bounds.ts';
import type { CallVariables } from '../variables.ts';

/** What the conditions a call's type parameters are declared with are read through. */
type ConditionRules = Pick<TypeRules, 'knownBoundsOf' | 'knownOf'>;

/** Two of a call's variables a condition relates, the first below the second. */
type Relation = readonly [OpenKey, OpenKey];

/** What a call's conditions give its variables (the banner). */
interface CallConditions {
  /** The own and entry bounds, by the variable they bound. */
  readonly bounds: ReadonlyMap<OpenKey, VariableBounds>;
  /** The pairs related in the bound store. */
  readonly relations: readonly Relation[];
}

/** One bound a condition gives a variable of a call, in its role. */
interface ConditionBound {
  readonly variable: OpenKey;
  readonly role: 'equal' | 'lower' | 'upper';
  readonly type: Type;
  readonly source: Extract<BoundSource, 'own' | 'entry'>;
}

/** Each call's conditions, read once per inference of it. */
const conditionsByCall = new WeakMap<CallVariables, CallConditions>();

/** The bounds `variable`, one of `call`'s, takes from its call's conditions (the banner). */
export function conditionBoundsOf(
  call: CallVariables,
  variable: OpenKey,
  rules: ConditionRules,
): VariableBounds {
  return conditionsOf(call, rules).bounds.get(variable) ?? noBounds;
}

/**
 * The pairs of `call`'s variables its parameters' conditions relate, the first below the second:
 * `T within U` relates `T` below `U`, and `exactly` both ways, as the bound store relates a function
 * type's parameter to what it is given (system/bounding/bounds.ts `relate`).
 */
export function relatedByConditions(
  call: CallVariables,
  rules: ConditionRules,
): readonly Relation[] {
  return conditionsOf(call, rules).relations;
}

function conditionsOf(call: CallVariables, rules: ConditionRules): CallConditions {
  return memo(conditionsByCall, call, () => {
    const read = call.variables.map((variable) => conditionsOfVariable(call, variable, rules));
    return {
      bounds: gathered(read.flatMap(({ bounds }) => bounds)),
      relations: read.flatMap(({ relations }) => relations),
    };
  });
}

/**
 * What the conditions of the parameter `variable` stands for give: its own condition, a bound
 * where it names a type and a relation where it names another of the call's parameters; and its
 * shape's entries' bounds.
 */
function conditionsOfVariable(
  call: CallVariables,
  variable: OpenKey,
  rules: ConditionRules,
): { readonly bounds: readonly ConditionBound[]; readonly relations: readonly Relation[] } {
  const parameter = call.parameterOf(variable);
  if (parameter === undefined || parameter.kind === 'Variable') {
    return { bounds: [], relations: [] };
  }
  const entries = entryBoundsOf(call, parameter, rules);
  const { within, exactly } = guaranteedBy(rules.knownBoundsOf(parameterType(parameter)));
  const named = exactly ?? within;
  if (named === undefined) {
    return { bounds: entries, relations: [] };
  }
  const type = call.freshened(named);
  const other = variableIn(call, type);
  if (other === undefined) {
    const role = exactly === undefined ? 'upper' : 'equal';
    return { bounds: [{ variable, role, type, source: 'own' }, ...entries], relations: [] };
  }
  const below: Relation = [variable, other];
  return {
    bounds: entries,
    relations: exactly === undefined ? [below] : [below, [other, variable]],
  };
}

/**
 * The bounds `parameter`'s shape gives the call's variables its entries name: each the type of its
 * field in the parameter's variable, below or equal to the named one (the banner).
 */
function entryBoundsOf(
  call: CallVariables,
  parameter: ParameterKey,
  rules: Pick<TypeRules, 'knownOf'>,
): readonly ConditionBound[] {
  const self = call.typeOf(parameter);
  const { shape } = guaranteedBy(rules.knownOf(parameterType(parameter)));
  if (self === undefined || shape === undefined) {
    return [];
  }
  return shape.entries.flatMap(({ field, condition }): readonly ConditionBound[] => {
    const entry = guaranteedBy(condition);
    const named = entry.exactly ?? entry.within;
    const target = named === undefined ? undefined : variableIn(call, call.freshened(named));
    if (target === undefined) {
      return [];
    }
    const type: Type = { kind: 'field', of: self, key: literalType(field) };
    const role = entry.exactly === undefined ? 'lower' : 'equal';
    return [{ variable: target, role, type, source: 'entry' }];
  });
}

/** A variable's bounds being gathered, before they are frozen into `VariableBounds`. */
interface Gathering {
  equal: Bound | undefined;
  readonly lower: LowerBound[];
  readonly upper: Bound[];
}

/** `given`, by the variable each bounds. */
function gathered(given: readonly ConditionBound[]): ReadonlyMap<OpenKey, VariableBounds> {
  const byVariable = new Map<OpenKey, Gathering>();
  for (const { variable, role, type, source } of given) {
    const bounds = memo(
      byVariable,
      variable,
      (): Gathering => ({ ...noBounds, lower: [], upper: [] }),
    );
    // Made by no construct's match, a condition's bound is no consumer's (`fromConsumer`).
    const bound = { type, source, by: undefined };
    if (role === 'equal') {
      bounds.equal ??= bound;
    } else if (role === 'lower') {
      bounds.lower.push(asLower(bound));
    } else {
      bounds.upper.push(bound);
    }
  }
  return new Map([...byVariable].map(([variable, bounds]) => [variable, { ...bounds }]));
}

/** The variable of one of `call`'s parameters `type` is; undefined for any other type. */
function variableIn(call: CallVariables, type: Type): OpenKey | undefined {
  return type.kind === 'variable' && call.parameterOf(type.variable) !== undefined
    ? type.variable
    : undefined;
}

/** What each pair of bounds `withConditions` met made, so every reading of one pair is one object. */
const merged = new WeakMap<VariableBounds, WeakMap<VariableBounds, VariableBounds>>();

/**
 * `found`, a variable's bounds matching found, with those its conditions give (`conditions`): an
 * equality matching found stands before a condition's.
 */
export function withConditions(found: VariableBounds, conditions: VariableBounds): VariableBounds {
  if (conditions === noBounds) {
    return found;
  }
  return memo(
    memo(merged, found, () => new WeakMap()),
    conditions,
    () => ({
      equal: found.equal ?? conditions.equal,
      lower: [...found.lower, ...conditions.lower],
      upper: [...found.upper, ...conditions.upper],
    }),
  );
}

/**
 * `bounds` as settling reads them first: none where a variable's own condition is all that bounds
 * it, so that settles it only beside another bound (the banner).
 */
export function discounted(bounds: VariableBounds): VariableBounds {
  const isOwn = (bound: Bound) => bound.source === 'own';
  const onlyOwn =
    bounds.lower.length === 0 &&
    bounds.upper.every(isOwn) &&
    (bounds.equal === undefined || isOwn(bounds.equal));
  return onlyOwn ? noBounds : bounds;
}
