/**
 * The parts of fresh aggregates still have producers when their aggregates join (§4.2).
 * Collect the lower bounds at corresponding positions before settling any one item. A
 * stored aggregate supplies its concrete parts and has no construction variable to guide.
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { pairedParts } from '../../fitting/fit/paired-parts.ts';
import { numericEvidence } from '../../fitting/producer.ts';
import { heldBesideNone } from '../../fitting/unwrapped.ts';
import type { OpenKey, Type, Variable } from '../../type/index.ts';
import { baseOf } from '../../type/literals.ts';
import { typeChildren } from '../../type/type-children.ts';
import type { LowerBound } from '../variable-bounds.ts';
import type { SettlingView } from './settle.ts';

/** Joint numeric destinations for the fresh parts of aggregates and branches under the same join. */
export function aggregateGuides(
  parameters: readonly OpenKey[],
  view: SettlingView,
): ReadonlyMap<OpenKey, Type> {
  const evidence = new Map<OpenKey, Set<LowerBound>>();
  function collect(key: OpenKey, bounds: readonly LowerBound[]): void {
    const group = evidence.get(key) ?? new Set<LowerBound>();
    for (const bound of bounds) {
      group.add(bound);
    }
    evidence.set(key, group);
  }

  for (const key of parameters) {
    const { lower } = view.boundsOf(key);
    if (lower.length > 1) {
      collectParts(lower, { view, collect }, new Set());
      if (lower.some((bound) => numericEvidence(bound, view.rules) !== undefined)) {
        for (const child of pendingBelow(key, view)) {
          collect(child, lower);
        }
      }
    }
  }
  return destinations(evidence, view);
}

function destinations(
  evidence: ReadonlyMap<OpenKey, ReadonlySet<LowerBound>>,
  view: SettlingView,
): ReadonlyMap<OpenKey, Type> {
  const guides = new Map<OpenKey, Type>();
  for (const [key, bounds] of evidence) {
    const lower = [...bounds];
    const joined = view.join(key, lower, []);
    if (joined !== undefined && lower.some((bound) => needsNumericContext(bound, joined, view))) {
      guides.set(key, joined);
    }
  }
  return guides;
}

/** Ordinary literal-base joins keep the usual settling policy, including singleton expectations. */
function needsNumericContext(bound: LowerBound, target: Type, view: SettlingView): boolean {
  const source = numericEvidence(bound, view.rules);
  if (source === undefined) {
    return false;
  }
  const base = baseOf(bound.type);
  return !view.fits({ type: base }, target) && view.fits({ type: base, numeric: source }, target);
}

/**
 * Whether `key` is an expression's placeholder, standing for a value an expression produces; an
 * expected field shape guides construction but produces no value of its own.
 */
function producesValue(key: OpenKey): boolean {
  return key.kind === 'Variable' && key.origin.of === 'expression';
}

/** The producer variables that supplied the pending numbers of a branch used in another join. */
function* pendingBelow(key: OpenKey, view: SettlingView): Generator<OpenKey> {
  const pending = [...view.relatedOf(key).below];
  const seen = new Set<OpenKey>();
  for (let child = pending.pop(); child !== undefined; child = pending.pop()) {
    if (
      !seen.has(child) &&
      producesValue(child) &&
      view.boundsOf(child).lower.some((bound) => numericEvidence(bound, view.rules) !== undefined)
    ) {
      seen.add(child);
      yield child;
      pending.push(...view.relatedOf(child).below);
    }
  }
}

/** Expression placeholders include individual tuple elements. Declaration variables are fresh
 * only at core constructors, including named structs; indented values reach these after desugaring. */
export function constructionVariable(key: OpenKey | undefined): Variable | undefined {
  if (key?.kind !== 'Variable') {
    return undefined;
  }
  if (producesValue(key)) {
    return key;
  }
  const { origin } = key;
  if (origin.of !== 'parameter' || origin.site.kind !== 'at') {
    return undefined;
  }
  switch (origin.site.node.kind) {
    case 'ArrayLiteral':
    case 'MapLiteral':
    case 'StructLiteral':
    case 'NewStructLiteral':
      return key;
    default:
      return undefined;
  }
}

function isAggregate(type: Type): boolean {
  return type.kind === 'nominal' || type.kind === 'tuple' || type.kind === 'anonymous';
}

function partVariable(type: Type): Variable | undefined {
  return type.kind === 'variable' ? constructionVariable(type.variable) : undefined;
}

const constructionParts = new WeakMap<Type, boolean>();

/** A stored recursive type can describe infinitely many values. Only the finite parts of
 * an aggregate under construction can supply a variable to guide at a deeper position. */
function containsConstruction(type: Type): boolean {
  if (type.kind === 'variable') {
    return partVariable(type) !== undefined;
  }
  if (type.kind !== 'union' && !isAggregate(type)) {
    return false;
  }
  return memo(constructionParts, type, () => typeChildren(type).some(containsConstruction));
}

interface Gathering {
  readonly view: SettlingView;
  readonly collect: (key: OpenKey, producers: readonly LowerBound[]) => void;
}

/** The same positions of a common head: tuple elements, nominal arguments, or shape fields. */
function collectParts(
  inputs: readonly LowerBound[],
  gathering: Gathering,
  seen: ReadonlySet<OpenKey>,
): void {
  if (!inputs.some(({ type }) => containsConstruction(type))) {
    return;
  }
  const parts: LowerBound[][] = [];
  let head: Type | undefined;
  for (const input of inputs) {
    const value = heldBesideNone(input.type, gathering.view.rules);
    if (value !== undefined) {
      head ??= value;
      if (!isAggregate(head)) {
        return;
      }
      const pairs = pairedParts(head, value);
      if (pairs === undefined) {
        return;
      }
      for (const [index, { second }] of pairs.entries()) {
        const group = parts[index] ?? [];
        group.push({ ...input, type: second, fresh: false, numeric: undefined });
        parts[index] = group;
      }
    }
  }
  for (const group of parts) {
    collectItems(group, gathering, seen);
  }
}

function collectItems(
  items: readonly LowerBound[],
  gathering: Gathering,
  seen: ReadonlySet<OpenKey>,
): void {
  const fresh = new Set<OpenKey>();
  const expanded = new Set(seen);
  const producers: LowerBound[] = [];
  for (const item of items) {
    const key = partVariable(item.type);
    if (key === undefined) {
      producers.push(item);
    } else if (seen.has(key)) {
      return;
    } else {
      expanded.add(key);
      const { lower, equal } = gathering.view.boundsOf(key);
      if (equal !== undefined) {
        producers.push({ ...item, type: gathering.view.tentative(equal.type) ?? equal.type });
      } else if (lower.length === 0) {
        return;
      } else {
        fresh.add(key);
        producers.push(...lower);
      }
    }
  }
  collectProducers(producers, fresh, gathering, expanded);
}

/** A scalar position supplies joint numeric bounds. An aggregate position shares them recursively. */
function collectProducers(
  producers: readonly LowerBound[],
  fresh: ReadonlySet<OpenKey>,
  gathering: Gathering,
  seen: ReadonlySet<OpenKey>,
): void {
  if (producers.some((bound) => numericEvidence(bound, gathering.view.rules) !== undefined)) {
    for (const key of fresh) {
      gathering.collect(key, producers);
    }
  } else {
    collectParts(producers, gathering, seen);
  }
}
