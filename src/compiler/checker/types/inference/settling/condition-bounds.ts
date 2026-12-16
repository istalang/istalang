/**
 * What a call's variables take from the conditions of the parameters they stand for (proposal 22,
 * Rule 4), beside the bounds matching finds:
 *
 * - A parameter's `within U` bounds its variable above by `U`, and `exactly U` gives it `U` as its
 *   equality: its own bounds. A trait or a shape adds none.
 * - One naming another of the call's parameters relates the two in the bound store as a function
 *   type's parameter relates them (§8.1, `callConditionsOf`): `T within U` puts `T` below `U`, so
 *   `U` takes what `T` is given and `T` what bounds `U`; `exactly` relates them both ways.
 * - A shape's entry relating its field to another parameter bounds that one by the field's type,
 *   read once the subject settles: `S: { value: V }` gives `V` the lower bound `S["value"]`, and
 *   `value: exactly V` the equality.
 * - An entry naming a type that holds others of the call's parameters deeper (`value: Array<V>`,
 *   decision 36) is matched against each value its subject is given, as a parameter's type is
 *   against an argument's: the subject is related to `any({ value }<Array<V>>)`, the entry as a
 *   type, by the bound store (system/bounding/bounds/bound-rules.ts `BoundRules.matchedAgainst`),
 *   so `Wrap{value: [1]}` gives `V` an `Int`. A within naming such a type (`S: Array<V>`) is
 *   matched alike, as itself.
 *
 * Settling reads the own and entry bounds beside those matching found (`BoundSource`,
 * ../system-reading.ts): they never refuse an argument, as the conditions they come from are judged
 * once the call is settled; a parameter's own settle it only beside some other bound
 * (`discounted`), so a call giving nothing still asks for its type arguments; and settling sets them
 * aside where they disagree with what the call gives (settling/settle.ts).
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { anyOf } from '../../algebra/index.ts';
import { guaranteedBy, holdingTypeOf } from '../../conditions/reading/guarantees.ts';
import { openKeysIn } from '../../parts/type-parts.ts';
import { type OpenKey, type ParameterKey, parameterType, type Type } from '../../type/index.ts';
import { literalType } from '../../type/literals.ts';
import { isPrimitive } from '../../type/primitives.ts';
import { convertedTrait } from '../../type/traits/trait.ts';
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
type ConditionRules = Pick<TypeRules, 'knownBoundsOf' | 'knownOf' | 'traitImplies'>;

/** Two of a call's variables a condition relates, the first below the second. */
type Relation = readonly [OpenKey, OpenKey];

/** What a call's conditions give its variables (the banner). */
interface CallConditions {
  /** The own and entry bounds, by the variable they bound. */
  readonly bounds: ReadonlyMap<OpenKey, VariableBounds>;
  /** The pairs related in the bound store. */
  readonly relations: readonly Relation[];
  /** The types each value a subject is given is matched against, by subject. */
  readonly matched: ReadonlyMap<OpenKey, readonly Type[]>;
}

/** A type holding others of a call's variables each value `subject` is given is matched against. */
interface ConditionMatch {
  readonly subject: OpenKey;
  readonly type: Type;
}

/** One bound a condition gives a variable of a call, in its role. */
interface ConditionBound {
  readonly variable: OpenKey;
  readonly role: 'equal' | 'lower' | 'upper';
  readonly type: Type;
  readonly source: Extract<BoundSource, 'own' | 'entry'>;
}

/** What one variable's conditions give, its bounds not yet gathered by the variable they bound. */
type VariableConditions = Omit<CallConditions, 'bounds' | 'matched'> & {
  readonly bounds: readonly ConditionBound[];
  readonly matched: readonly ConditionMatch[];
};

/** Each call's conditions, read once per inference of it. */
const conditionsByCall = new WeakMap<CallVariables, CallConditions>();

/**
 * What `call`'s parameters' conditions give (the banner): each variable's bounds, the pairs of its
 * variables they relate, `within` below and `exactly` both ways as the bound store relates a
 * function type's parameter to what it is given (system/bounding/bounds/index.ts `relate`), and
 * the types the values its subjects are given are matched against.
 */
export function callConditionsOf(call: CallVariables, rules: ConditionRules): CallConditions {
  return memo(conditionsByCall, call, () => {
    const read = call.variables.map((variable) => conditionsOfVariable(call, variable, rules));
    return {
      bounds: gathered(read.flatMap(({ bounds }) => bounds)),
      relations: read.flatMap(({ relations }) => relations),
      matched: bySubject(read.flatMap(({ matched }) => matched)),
    };
  });
}

/** `matches` as the types each subject's values are matched against. */
function bySubject(matches: readonly ConditionMatch[]): ReadonlyMap<OpenKey, readonly Type[]> {
  const types = new Map<OpenKey, readonly Type[]>();
  for (const { subject, type } of matches) {
    types.set(subject, [...(types.get(subject) ?? []), type]);
  }
  return types;
}

/**
 * What the conditions of the parameter `variable` stands for give: its own condition, a bound
 * where it names a type and a relation where it names another of the call's parameters; and its
 * shape's entries' bounds; and the types holding others of them each value it is given is matched
 * against.
 */
function conditionsOfVariable(
  call: CallVariables,
  variable: OpenKey,
  rules: ConditionRules,
): VariableConditions {
  const parameter = call.parameterOf(variable);
  if (parameter === undefined || parameter.kind === 'Variable') {
    return { bounds: [], relations: [], matched: [] };
  }
  const { bounds: entries, matched: matchedEntries } = entryReadsOf(call, parameter, rules);
  const own = guaranteedBy(rules.knownBoundsOf(parameterType(parameter)));
  const named = holdingTypeOf(own);
  if (named === undefined) {
    return { bounds: entries, relations: [], matched: matchedEntries };
  }
  const type = call.freshened(named);
  const other = variableIn(call, type);
  if (other === undefined) {
    const role = own.exactly === undefined ? 'upper' : 'equal';
    const matched = holdsVariables(call, type) ? [{ subject: variable, type }] : [];
    return {
      bounds: [{ variable, role, type, source: 'own' }, ...entries],
      relations: [],
      matched: [...matched, ...matchedEntries],
    };
  }
  const below: Relation = [variable, other];
  return {
    bounds: entries,
    relations: own.exactly === undefined ? [below] : [below, [other, variable]],
    matched: matchedEntries,
  };
}

/**
 * What `parameter`'s shape entries give the call: an entry naming another of its variables bounds
 * that one by the field's type in the parameter's variable, below or equal to it; an entry naming
 * a type holding others of them deeper is matched against each value the subject is given (the
 * banner).
 */
function entryReadsOf(
  call: CallVariables,
  parameter: ParameterKey,
  rules: Pick<TypeRules, 'knownOf' | 'traitImplies'>,
): Omit<VariableConditions, 'relations'> {
  const self = call.typeOf(parameter);
  const { shape } = guaranteedBy(rules.knownOf(parameterType(parameter)));
  if (self === undefined || shape === undefined) {
    return { bounds: [], matched: [] };
  }
  const bounds: ConditionBound[] = [];
  const matched: ConditionMatch[] = [];
  for (const { field, condition } of shape.entries) {
    const entry = guaranteedBy(condition);
    const named = holdingTypeOf(entry);
    const type = named === undefined ? undefined : call.freshened(named);
    const target = type === undefined ? undefined : variableIn(call, type);
    if (target !== undefined) {
      const role = entry.exactly === undefined ? 'lower' : 'equal';
      const fieldType: Type = { kind: 'field', of: self, key: literalType(field) };
      bounds.push({ variable: target, role, type: fieldType, source: 'entry' });
    } else if (type !== undefined && holdsVariables(call, type)) {
      const traitBound = { trait: convertedTrait(field), arguments: [type] };
      matched.push({ subject: self.variable, type: anyOf([traitBound], rules) });
    }
  }
  return { bounds, matched };
}

/** A variable's bounds being gathered, before they are frozen into `VariableBounds`. */
interface Gathering {
  equal: Bound | undefined;
  readonly lower: LowerBound[];
  readonly upper: Bound[];
  readonly converting: readonly Bound[];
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

/** Whether `type` holds a variable of one of `call`'s parameters. */
function holdsVariables(call: CallVariables, type: Type): boolean {
  return openKeysIn(type).some((key) => call.parameterOf(key) !== undefined);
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
      converting: found.converting,
    }),
  );
}

/**
 * `bounds` as settling reads them first: none where a variable's own condition is all that bounds
 * it, so that settles it only beside another bound (the banner); a `Never` below bounds nothing,
 * any variable's, as it is within every type and joins to what it meets (proposal 23, Rule 7).
 */
export function discounted(bounds: VariableBounds): VariableBounds {
  const isOwn = (bound: Bound) => bound.source === 'own';
  const onlyOwn =
    bounds.lower.every(({ type }) => isPrimitive(type, 'Never')) &&
    bounds.upper.every(isOwn) &&
    (bounds.equal === undefined || isOwn(bounds.equal));
  return onlyOwn ? noBounds : bounds;
}
