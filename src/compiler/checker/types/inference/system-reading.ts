/**
 * What a system's variables are as read from outside it (system/index.ts), by what it holds alone:
 * so far (`tentativeOf`), fixed (`fixedIn`), and what settling waits on (`waitsOn`). Each reads the
 * system through `SystemReading`, so none mutates it. What the system reads of itself while solving
 * is system/reading.ts's; whether a struct takes a literal's anonymous struct is
 * anonymous-struct-expectations.ts's.
 */

import type { Fitting } from '../fitting/fit/index.ts';
import { fitOf, matchConversion } from '../fitting/fit/index.ts';
import type { TypedProducer } from '../fitting/producer.ts';
import { substitute } from '../parts/substitution.ts';
import { mentionsError, openKeysIn } from '../parts/type-parts.ts';
import type { OpenKey, Type } from '../type/index.ts';
import { errorType } from '../type/primitives.ts';
import { anonymousStructExpected, takesAnonymousStruct } from './anonymous-struct-expectations.ts';
import { aggregateGuides, constructionVariable } from './settling/aggregate-agreement.ts';
import { callConditionsOf, discounted, withConditions } from './settling/condition-bounds.ts';
import type { SettlingView } from './settling/settle.ts';
import { typedBounds } from './shapes.ts';
import {
  type Bound,
  type BoundUse,
  givenFromBelow,
  hasBounds,
  isAdvice,
  type LowerBound,
  mentionedBy,
  noBounds,
  type Related,
  relativesOf,
  usesIn,
  type VariableBounds,
} from './variable-bounds.ts';
import type { CallVariables } from './variables.ts';

/** What reading a system's variables needs of it. */
export interface SystemReading {
  readonly fitting: Fitting;
  readonly isVariable: (key: OpenKey) => boolean;
  /** The call `variable` is one of the variables of. */
  readonly callOf: (variable: OpenKey) => CallVariables | undefined;
  readonly givenOf: (variable: OpenKey) => Type | undefined;
  /**
   * What `variable` is taken as found as (`fixedByBounds`), each variable read once per state of
   * the system, as readiness and fixing ask it of every variable they pass.
   */
  readonly fixedOf: (variable: OpenKey) => Type | undefined;
  readonly boundsOf: (variable: OpenKey) => VariableBounds;
  /** The variables `variable` is related to (system/bounding/bounds/index.ts). */
  readonly relatedOf: (variable: OpenKey) => Related;
  /**
   * Whether `variable` stands for a parameter ranging over literals, some or one of them, which keeps
   * those it is given (settling/fillings.ts `Ranging`).
   */
  readonly rangesOverLiterals: (variable: OpenKey) => boolean;
  /** The type `lower` bounds of `variable` join to (settling/fillings.ts). */
  readonly join: (
    variable: OpenKey,
    lower: readonly LowerBound[],
    upper: readonly Bound[],
  ) => Type | undefined;
  /** What `variable` falls back to where no bound settles it: the error type or `Never` it met. */
  readonly fallbackOf: (variable: OpenKey) => Type | undefined;
  /**
   * The uses a body local's `variable` refused, noted rather than failing
   * (system/bounding/binding.ts).
   */
  readonly refusedOf: (variable: OpenKey) => readonly BoundUse[];
  /** The system's variables. */
  readonly variables: () => Iterable<OpenKey>;
  /**
   * Whether another system's solve settles `variable`, a body's local's or one borrowed, so this
   * one's solve holds it open: solving and routine fixing here read it as itself
   * (system/reading.ts `knownAs`). A choice made now may still fix it here, by its owner's policy
   * (system/fixing.ts `fixJointlyIn`); a lent system hands that fix back.
   */
  readonly settledElsewhere: (variable: OpenKey) => boolean;
  /** Whether `variable` was borrowed from a lender, whose policy settles it. */
  readonly isBorrowed: (variable: OpenKey) => boolean;
}

/**
 * The variables `types` mention, and every one they reach through their bounds and relations, each
 * once, as they are reached, so a search stops at the one it looks for; of those `passes` refuses,
 * none they reach.
 */
export function* reachedFrom(
  types: readonly Type[],
  reading: SystemReading,
  passes: (variable: OpenKey) => boolean = () => true,
): Generator<OpenKey, void, undefined> {
  const reached = new Set<OpenKey>();
  const pending = types.flatMap(openKeysIn);
  for (let variable = pending.pop(); variable !== undefined; variable = pending.pop()) {
    if (reading.isVariable(variable) && !reached.has(variable)) {
      reached.add(variable);
      yield variable;
      if (passes(variable)) {
        pending.push(
          ...mentionedBy(reading.boundsOf(variable)),
          ...relativesOf(reading.relatedOf(variable)),
        );
      }
    }
  }
}

/**
 * Whether a value of `type` met the error type in the system `reading` reads: it mentions it, or a
 * variable it reaches (`reachedFrom`) met it (`fallbackOf`), or is fixed as or bounded by a type
 * mentioning it. Each is a failure its owner reports: a mistake where it arose, or a call that can't
 * be made, which gave its arguments the error type (`CallSystem.abandon`) and reports once solved.
 */
export function reachesError(type: Type, reading: SystemReading): boolean {
  const met = (variable: OpenKey) => {
    const fixed = reading.fixedOf(variable);
    return (
      reading.fallbackOf(variable)?.kind === 'error' ||
      (fixed !== undefined && mentionsError(fixed)) ||
      usesIn(reading.boundsOf(variable)).some(({ bound }) => mentionsError(bound.type))
    );
  };
  return mentionsError(type) || [...reachedFrom([type], reading)].some(met);
}

/**
 * What `variable`'s bounds, as `bounds` reads them, tell so far: its equality, its lower bounds'
 * join, else its upper bound; where none bounds it, the error type or `Never` it met, which bound
 * nothing (`fallbackOf`), so a candidate reads `E` of `Result<T, E>` given a `Result<Int, Never>`
 * as the `Never` it takes, not as open. Settling takes a parameter's default (§8.1) before that
 * fallback, which no reading so far knows of: `E = String` there settles to `String`.
 */
export function tentativeOf(
  variable: OpenKey,
  reading: SystemReading,
  bounds: VariableBounds = reading.boundsOf(variable),
): Type | undefined {
  const { equal, lower, upper } = bounds;
  if (equal !== undefined) {
    return equal.type;
  }
  if (lower.length > 0) {
    // A variable a bound mentions may be fixed already (system/fixing.ts), which tells the bound
    // more.
    const fixedLower = lower.map((bound) => ({ ...bound, type: fixedIn(bound.type, reading) }));
    return reading.join(variable, fixedLower, upper);
  }
  if (upper.length === 0) {
    return reading.fallbackOf(variable);
  }
  const fits = (found: Type, expected: Type) =>
    fitOf(found, expected, reading.fitting) !== undefined;
  return upper.find((bound) => upper.every((other) => fits(bound.type, other.type)))?.type;
}

/**
 * `type` with each variable what its bounds tell so far, and so on for those that mentions, as
 * `struct{x: 1}`'s anonymous struct mentions its fresh literal's; undefined where one's tell
 * nothing, or tell only of themselves.
 */
export function tentativeIn(
  type: Type,
  reading: SystemReading,
  seen: ReadonlySet<OpenKey> = new Set(),
): Type | undefined {
  const found = new Map<OpenKey, Type>();
  for (const variable of openKeysIn(type).filter(reading.isVariable)) {
    const tentative = seen.has(variable) ? undefined : tentativeOf(variable, reading);
    const told =
      tentative === undefined
        ? undefined
        : tentativeIn(tentative, reading, new Set(seen).add(variable));
    if (told === undefined) {
      return undefined;
    }
    found.set(variable, told);
  }
  return found.size === 0 ? type : substitute(type, found, reading.fitting);
}

/**
 * The variables of the system `type` mentions that aren't taken as found yet, read through what is
 * (`fixedIn`): one a choice fixed as mentioning a variable it held open mentions that one.
 */
export function openIn(type: Type, reading: SystemReading): readonly OpenKey[] {
  return openKeysIn(fixedIn(type, reading)).filter(
    (key) => reading.isVariable(key) && reading.fixedOf(key) === undefined,
  );
}

/**
 * Whether checking a value of `inputs` waits on what judging values of `given` bounds: both reach,
 * through bounds and relations (`reachedFrom`), a variable still open, so what those values turn
 * out to be still bounds what `inputs` are. A bound is read one way, from the variable it bounds,
 * so `T` of `T >= Box<U>` reaches `U` but not the other way: hence reach from both. A fixed
 * variable passes on only what it is fixed as, a variable standing for itself if any.
 */
export function waitsOn(inputs: Type, given: readonly Type[], reading: SystemReading): boolean {
  const isOpen = (variable: OpenKey) => reading.fixedOf(variable) === undefined;
  // Read as fixed, so one fixed as a variable standing for itself reaches it.
  const read = (type: Type) => fixedIn(type, reading);
  const waiting = new Set([...reachedFrom([read(inputs)], reading, isOpen)].filter(isOpen));
  if (waiting.size === 0) {
    return false;
  }
  for (const variable of reachedFrom(given.map(read), reading, isOpen)) {
    if (waiting.has(variable)) {
      return true;
    }
  }
  return false;
}

/** `type` with each variable taken as found (`fixedOf`) in place, the rest left. */
export function fixedIn(type: Type, reading: SystemReading): Type {
  const fixed = new Map<OpenKey, Type>();
  for (const variable of openKeysIn(type)) {
    const found = reading.isVariable(variable) ? reading.fixedOf(variable) : undefined;
    if (found !== undefined) {
      fixed.set(variable, found);
    }
  }
  return fixed.size === 0 ? type : substitute(type, fixed, reading.fitting);
}

/**
 * Which siblings of a variable tell what is expected of it (`expectationOf`): all of them; those of
 * a type of their own alone, as a `struct{…}`, which gives none, takes the join of the typed values
 * beside it (shapes.ts `isAnonymousStruct`); or none.
 */
type SiblingsTelling = 'all' | 'typed' | 'none';

/** What of a variable's bounds each way of siblings telling reads (`SiblingsTelling`). */
const siblingsReadings = {
  all: (bounds) => bounds,
  typed: typedBounds,
  none: undefined,
} as const satisfies Record<
  SiblingsTelling,
  ((bounds: VariableBounds) => VariableBounds) | undefined
>;

/** What is expected so far of `type`, open, when it is one of the system's variables (`expectationOf`). */
export function expectationIn(
  type: Type,
  reading: SystemReading,
  siblings: SiblingsTelling = 'all',
): Type | undefined {
  return type.kind === 'variable' && reading.isVariable(type.variable)
    ? expectationOf(type.variable, reading, siblings)
    : undefined;
}

/**
 * What is expected of `variable` so far (i2-scope.md §3): the error type where it met it, as a
 * placeholder an unmade call abandoned did; what it is taken as, else its equality, else an upper
 * bound, the arguments' first; else what a variable it is related to from below is expected to
 * be, or what the `siblings` bounding that one give.
 */
export function expectationOf(
  variable: OpenKey,
  reading: SystemReading,
  siblings: SiblingsTelling = 'all',
): Type | undefined {
  const read = siblingsReadings[siblings];
  return toldFromAbove(variable, reading, {
    own: (each) => ownExpectation(each, reading),
    through: read && ((above) => siblingType(above, reading, read(reading.boundsOf(above)))),
  });
}

/** What `variable` itself tells is expected of it (`expectationOf`), none from a related one. */
function ownExpectation(variable: OpenKey, reading: SystemReading): Type | undefined {
  if (reading.fallbackOf(variable)?.kind === 'error') {
    return errorType;
  }
  const anonymousStruct = anonymousStructExpected(variable, reading, (part) =>
    tentativeIn(part, reading),
  );
  if (anonymousStruct !== undefined) {
    return anonymousStruct;
  }
  const { equal, upper } = reading.boundsOf(variable);
  const bound = equal ?? upper.find((each) => !isAdvice(each)) ?? upper.find(isAdvice);
  return reading.fixedOf(variable) ?? bound?.type;
}

/** What a walk up from a variable reads (`toldFromAbove`). */
interface ToldFromAbove {
  /** What a variable tells itself. */
  readonly own: (variable: OpenKey) => Type | undefined;
  /** What a variable above tells where neither it nor one above it does. */
  readonly through?: ((above: OpenKey) => Type | undefined) | undefined;
}

/**
 * What `variable` tells (`own`), else the first a variable it is related to from below tells, each
 * walked once: a branch that is an item of a literal is told what the item is.
 */
function toldFromAbove(
  variable: OpenKey,
  reading: SystemReading,
  told: ToldFromAbove,
  seen = new Set<OpenKey>(),
): Type | undefined {
  if (seen.has(variable)) {
    return undefined;
  }
  seen.add(variable);
  const found = told.own(variable);
  if (found !== undefined) {
    return found;
  }
  for (const above of reading.relatedOf(variable).above.keys()) {
    const fromAbove = toldFromAbove(above, reading, told, seen) ?? told.through?.(above);
    if (fromAbove !== undefined) {
      return fromAbove;
    }
  }
  return undefined;
}

/**
 * Where a value of `type`, one of the system's variables, goes (variable-bounds.ts): what is
 * expected of it (`expectationIn`), else the first type its values convert into. A member's own
 * variable is matched by its consumer first, once its items are given, so the first is where the
 * member goes; one a later match made (a local's further use) is not. Undefined where neither
 * tells.
 */
export function destinationIn(type: Type, reading: SystemReading): Type | undefined {
  return (
    expectationIn(type, reading) ??
    (type.kind === 'variable' && reading.isVariable(type.variable)
      ? convertingOf(type.variable, reading)
      : undefined)
  );
}

/** The first type `variable`'s values convert into, else one told from above (`toldFromAbove`). */
function convertingOf(variable: OpenKey, reading: SystemReading): Type | undefined {
  return toldFromAbove(variable, reading, {
    own: (each) => reading.boundsOf(each).converting[0]?.type,
  });
}

/**
 * What the siblings bounding `variable`, as `bounds` reads them, tell: their tentative type, else,
 * where no one already decides it, their joint aggregate destinations.
 */
function siblingType(
  variable: OpenKey,
  reading: SystemReading,
  bounds: VariableBounds,
): Type | undefined {
  const tentative = tentativeOf(variable, reading, bounds);
  if (tentative !== undefined) {
    return tentative;
  }
  const { lower, upper } = bounds;
  if (
    lower.length < 2 ||
    !lower.some(({ type }) =>
      openKeysIn(type).some((key) => constructionVariable(key) !== undefined),
    )
  ) {
    return undefined;
  }
  const guides = aggregateGuides([variable], settlingViewOf(reading, new Set()));
  const closed: LowerBound[] = [];
  for (const bound of lower) {
    const type = tentativeIn(substitute(bound.type, guides, reading.fitting), reading);
    if (type === undefined) {
      return undefined;
    }
    closed.push({ ...bound, type });
  }
  return reading.join(variable, closed, upper);
}

/**
 * `variable`'s bounds as settling reads them: what matching found, with what its call's conditions
 * give (settling/condition-bounds.ts).
 */
function settlingBoundsOf(variable: OpenKey, reading: SystemReading): VariableBounds {
  const call = reading.callOf(variable);
  const found = reading.boundsOf(variable);
  return call === undefined
    ? found
    : withConditions(
        found,
        callConditionsOf(call, reading.fitting).bounds.get(variable) ?? noBounds,
      );
}

/**
 * What settling reads of a system (settling/settle.ts), `atTop` its variables at the top of the
 * result, each variable's bounds as settling reads them (`settlingBoundsOf`).
 */
export function settlingViewOf(reading: SystemReading, atTop: ReadonlySet<OpenKey>): SettlingView {
  const { fitting } = reading;
  return {
    rules: fitting,
    tentative: (type) => tentativeIn(type, reading),
    boundsOf: (parameter) => settlingBoundsOf(parameter, reading),
    isAtTop: (parameter) => atTop.has(parameter),
    callOf: reading.callOf,
    fits: (producer, expected) => fitsAsKnown(producer, expected, reading),
    takesAnonymousStruct: (target, anonymousStruct) =>
      takesAnonymousStruct(target, anonymousStruct, fitting),
    join: reading.join,
    fallbackOf: reading.fallbackOf,
    relatedOf: reading.relatedOf,
    rangesOverLiterals: reading.rangesOverLiterals,
  };
}

/**
 * Whether a value of `producer` fits `expected` as the system knows them, where either is a
 * variable another system settles, which settling here reads as itself (`settledElsewhere`): such a
 * variable is above each type it is given from below and below each of its upper bounds, so `"b"`
 * fits a local's item type a use already gave a `"b"`, as that local's own settling checks once.
 */
function fitsAsKnown(producer: TypedProducer, expected: Type, reading: SystemReading): boolean {
  const fits = (from: TypedProducer, into: Type) =>
    matchConversion(from, into, reading.fitting) !== undefined;
  if (fits(producer, expected)) {
    return true;
  }
  const standing = (type: Type) =>
    type.kind === 'variable' && reading.settledElsewhere(type.variable)
      ? reading.boundsOf(type.variable)
      : undefined;
  const below = standing(expected);
  const above = standing(producer.type);
  return (
    (below !== undefined && givenFromBelow(below).some(({ type }) => fits(producer, type))) ||
    (above !== undefined &&
      [...above.upper, ...(above.equal === undefined ? [] : [above.equal])].some(({ type }) =>
        fits({ type }, expected),
      ))
  );
}

/**
 * The variables `type` carries that nothing bounds, gives, relates or noted in the system `reading`
 * reads, a call's conditions included but for a variable's own bound alone: what a local's
 * initializer leaves to the local's uses (proposal 21, Rule 3), as `[]`'s item type or `holder()`'s
 * mark. A variable bounded carries what its bounds tell so far (`tentativeOf`), so `id(Bag{…})`
 * leaves `Bag`'s `T` open as `Bag{…}` does.
 */
export function unboundVariablesIn(type: Type, reading: SystemReading): ReadonlySet<OpenKey> {
  const unbound = new Set<OpenKey>();
  const seen = new Set<OpenKey>();
  const carried = (each: Type): void => {
    const unseen = openKeysIn(each).filter((key) => reading.isVariable(key) && !seen.has(key));
    for (const variable of unseen) {
      seen.add(variable);
      const bounds = discounted(settlingBoundsOf(variable, reading));
      const told =
        reading.givenOf(variable) ??
        (hasBounds(bounds) ? tentativeOf(variable, reading, bounds) : undefined);
      if (told !== undefined) {
        carried(told);
      } else if (!hasBounds(bounds) && isUnrelated(variable, reading)) {
        unbound.add(variable);
      }
    }
  };
  carried(type);
  return unbound;
}

/** Whether nothing relates `variable` or noted a fallback for it. */
function isUnrelated(variable: OpenKey, reading: SystemReading): boolean {
  return (
    reading.fallbackOf(variable) === undefined &&
    relativesOf(reading.relatedOf(variable)).length === 0
  );
}
