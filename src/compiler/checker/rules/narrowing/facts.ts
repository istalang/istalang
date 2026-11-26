/**
 * The operations on facts (../../contexts/narrowing.ts), each giving a new value: what a test
 * teaches on one route, and what routes meeting again keep.
 *
 * - A value is keyed by its root, then by its steps spelled apart (`.name` for a field, `#n` for a
 *   position), so a field `"0"` and position 0 never meet.
 * - A route a test proves no value takes (its type `Never`) runs nowhere; it keeps what it knew,
 *   so code checked there reads as it would have, and joins ignore it.
 * - A path's facts lie beside its parts': forgetting a value forgets its parts with it, and a part
 *   is one whose key extends the value's by whole steps (`.v` is no part of `.vw`).
 * - Where routes meet, a value keeps a fact only when every route that runs knows it: the union of
 *   what each knows. A route knowing nothing of it reads it as declared, which no fact narrows.
 */

import type { VariableEntity } from '../../../binder/entities.ts';
import type { Facts, PathStep, ValuePath } from '../../contexts/narrowing.ts';
import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { unionOf } from '../../types/algebra/index.ts';
import type { Type } from '../../types/type/index.ts';
import { isPrimitive } from '../../types/type/primitives.ts';

/** Where nothing is known: a body's start. */
export const noFacts: Facts = { reachable: true, known: new Map() };

/** The type `path` holds where `facts` hold; undefined where they know nothing of it. */
export function knownType(facts: Facts, path: ValuePath): Type | undefined {
  return facts.known.get(path.root)?.get(stepsKey(path.steps));
}

/**
 * `facts`, learning that the value `path` reaches holds `type`: none of it where `type` is `Never`,
 * which no value holds; for no path, only that.
 */
export function assume(facts: Facts, path: ValuePath | undefined, type: Type): Facts {
  if (!facts.reachable) {
    return facts;
  }
  if (isPrimitive(type, 'Never')) {
    return { reachable: false, known: facts.known };
  }
  if (path === undefined) {
    return facts;
  }
  const paths = new Map(facts.known.get(path.root));
  paths.set(stepsKey(path.steps), type);
  const known = new Map(facts.known);
  known.set(path.root, paths);
  return { reachable: true, known };
}

/** `facts`, where no code runs: what follows a `return`, a `break` or a call that never returns. */
export function unreachable(facts: Facts): Facts {
  return facts.reachable ? { reachable: false, known: facts.known } : facts;
}

/**
 * `facts`, knowing nothing of the value `path` reaches and its parts; with `partsOnly`, of its
 * parts alone, the value keeping what is known of it.
 */
export function forgettingPath(facts: Facts, path: ValuePath, partsOnly = false): Facts {
  const paths = facts.known.get(path.root);
  if (paths === undefined) {
    return facts;
  }
  const base = stepsKey(path.steps);
  const kept = [...paths].filter(([key]) => !reaches(base, key, partsOnly));
  if (kept.length === paths.size) {
    return facts;
  }
  const known = new Map(facts.known);
  if (kept.length === 0) {
    known.delete(path.root);
  } else {
    known.set(path.root, new Map(kept));
  }
  return { ...facts, known };
}

/** Whether the value keyed `key` is the one keyed `base`, unless `partsOnly`, or a part of it. */
function reaches(base: string, key: string, partsOnly: boolean): boolean {
  if (key === base) {
    return !partsOnly;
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
  const known = new Map<VariableEntity, Map<string, Type>>();
  for (const [root, paths] of first.known) {
    const joined = new Map<string, Type>();
    for (const [key, type] of paths) {
      const others = rest.map((route) => route.known.get(root)?.get(key));
      if (others.every((other) => other !== undefined)) {
        joined.set(key, unionOf([type, ...others], rules));
      }
    }
    if (joined.size > 0) {
      known.set(root, joined);
    }
  }
  return { reachable: true, known };
}

function stepsKey(steps: readonly PathStep[]): string {
  return steps.map((step) => (step.kind === 'field' ? `.${step.name}` : `#${step.index}`)).join('');
}
