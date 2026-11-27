/**
 * The operations on facts (../../contexts/narrowing.ts), each giving a new value: what a test
 * teaches on one route, and what routes meeting again keep.
 *
 * - A value is keyed by its root, then by its steps spelled apart (`.name` for a field, `#n` for a
 *   position), so a field `"0"` and position 0 never meet.
 * - A route a test proves no value takes (its type `Never`) runs nowhere; it keeps what it knew,
 *   so code checked there reads as it would have, and joins ignore it.
 * - A path's facts lie beside its parts': forgetting a value forgets its parts with it, and a part
 *   is one whose key extends the value's by whole steps (`.v` is no part of `.vw`). Which variant
 *   of an enum a value holds changes with its parts, so forgetting the parts forgets it too.
 * - Where routes meet, a value keeps a fact only when every route that runs knows it: the union of
 *   what each knows. A route knowing nothing of it reads it as declared, which no fact narrows.
 * - The variants an enum's value may hold are known of its type: a test teaching only its type
 *   keeps them while the type stays, one teaching them too keeps those it allows of them, and a
 *   value left none holds no value of its enum (./variants.ts `normalizedKnown`): where that is all
 *   its type holds, the route runs nowhere.
 */

import { sameEntries, sameMembers } from '../../../../foundation/structures/equality.ts';
import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type {
  Facts,
  Known,
  PathStep,
  ValuePath,
  Variants,
} from '../../contexts/narrowing-facts.ts';
import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { unionOf } from '../../types/algebra/index.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { isPrimitive } from '../../types/type/primitives.ts';
import { joinVariants, meetVariants, normalizedKnown, ofOneEnum } from './variants.ts';

/** Where nothing is known: a body's start. */
export const noFacts: Facts = { reachable: true, known: new Map() };

/** What `facts` know of the value `path` reaches; undefined where they know nothing of it. */
export function knownOf(facts: Facts, path: ValuePath): Known | undefined {
  return facts.known.get(path.root)?.get(stepsKey(path.steps));
}

/**
 * `facts`, learning `learned` of the value `path` reaches (the module's banner): none of it where
 * it holds no value, its type `Never` or no variant left; for no path, only that.
 */
export function assume(
  facts: Facts,
  path: ValuePath | undefined,
  { learned, rules }: { readonly learned: Known; readonly rules: AlgebraRules },
): Facts {
  if (!facts.reachable) {
    return facts;
  }
  const before = path === undefined ? undefined : knownOf(facts, path);
  const held = normalizedKnown(rules, {
    type: learned.type,
    variants: variantsKept(before, learned, rules),
  });
  if (isPrimitive(held.type, 'Never')) {
    return { reachable: false, known: facts.known };
  }
  if (path === undefined) {
    return facts;
  }
  const paths = new Map(facts.known.get(path.root));
  paths.set(stepsKey(path.steps), held);
  const known = new Map(facts.known);
  known.set(path.root, paths);
  return { reachable: true, known };
}

/**
 * The variants a value known as `before` may hold once `learned` is learned of it: what both allow
 * while it stays a value of one enum, else what `learned` says (./variants.ts).
 */
function variantsKept(
  before: Known | undefined,
  learned: Known,
  rules: AlgebraRules,
): Variants | undefined {
  const kept =
    before !== undefined && ofOneEnum(rules, before.type, learned.type)
      ? before.variants
      : undefined;
  return meetVariants(kept, learned.variants);
}

/** `facts`, where no code runs: what follows a `return`, a `break` or a call that never returns. */
export function unreachable(facts: Facts): Facts {
  return facts.reachable ? { reachable: false, known: facts.known } : facts;
}

/**
 * `facts`, knowing nothing of the value `path` reaches and its parts; with `partsOnly`, of its
 * parts alone, the value keeping its type but not which variant of an enum it holds, which a
 * callee changing its parts may change too.
 */
export function forgettingPath(facts: Facts, path: ValuePath, partsOnly = false): Facts {
  const paths = facts.known.get(path.root);
  if (paths === undefined) {
    return facts;
  }
  const base = stepsKey(path.steps);
  const kept = new Map<string, Known>();
  for (const [key, each] of paths) {
    if (!reaches(base, key)) {
      kept.set(key, each);
    } else if (partsOnly && key === base) {
      kept.set(key, { type: each.type });
    }
  }
  const known = new Map(facts.known);
  if (kept.size === 0) {
    known.delete(path.root);
  } else {
    known.set(path.root, kept);
  }
  return { ...facts, known };
}

/** Whether the value keyed `key` is the one keyed `base` or a part of it. */
function reaches(base: string, key: string): boolean {
  if (key === base) {
    return true;
  }
  const next = key[base.length];
  return key.startsWith(base) && (next === '.' || next === '#');
}

/** What holds wherever any of `routes` leads (the module's banner). */
export function joinFacts(routes: readonly Facts[], rules: AlgebraRules): Facts {
  const live = routes.filter((route) => route.reachable);
  const [first, ...rest] = live;
  if (first === undefined) {
    return { reachable: false, known: routes[0]?.known ?? noFacts.known };
  }
  if (rest.length === 0) {
    return first;
  }
  const known = new Map<VariableEntity, Map<string, Known>>();
  for (const [root, paths] of first.known) {
    const joined = new Map<string, Known>();
    for (const [key, each] of paths) {
      const others = rest.map((route) => route.known.get(root)?.get(key));
      if (others.every((other) => other !== undefined)) {
        joined.set(key, joinedKnown([each, ...others], rules));
      }
    }
    if (joined.size > 0) {
      known.set(root, joined);
    }
  }
  return { reachable: true, known };
}

/**
 * What routes knowing each of `known` of one value know of it: the union of their types, and the
 * variants any of them allows, where all are values of one enum (./variants.ts).
 */
function joinedKnown(each: readonly [Known, ...Known[]], rules: AlgebraRules): Known {
  const [first] = each;
  const type = unionOf(
    each.map((known) => known.type),
    rules,
  );
  const ofOne = each.every((other) => ofOneEnum(rules, first.type, other.type));
  const variants = ofOne ? joinVariants(each.map((known) => known.variants)) : undefined;
  return variants === undefined ? { type } : { type, variants };
}

/** Whether `one` and `other` know alike: both run, or neither, and the same of each value. */
export function sameFacts(one: Facts, other: Facts): boolean {
  return one.reachable === other.reachable && sameKnowledge(one.known, other.known);
}

const sameKnowledge = sameEntries<VariableEntity, ReadonlyMap<string, Known>>(
  sameEntries<string, Known>(
    (one, other) =>
      sameNormalForm(one.type, other.type) &&
      (one.variants === undefined || other.variants === undefined
        ? one.variants === other.variants
        : sameMembers(one.variants, other.variants)),
  ),
);

function stepsKey(steps: readonly PathStep[]): string {
  return steps.map((step) => (step.kind === 'field' ? `.${step.name}` : `#${step.index}`)).join('');
}
