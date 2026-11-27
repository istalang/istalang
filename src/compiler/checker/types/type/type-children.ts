/**
 * The types a type is built from, one level down, and a type rebuilt from new ones: the one order
 * every walk over a type's parts reads them in (../parts/type-parts.ts, the term graphs of
 * recursive types).
 *
 * - A recursive type (§4.6) is a node of a cyclic graph, so walking into its body would never end:
 *   what it is built from is its graph's parts, each largest type inside a node's body that refers
 *   to no node of the graph and to no parameter a type around it there binds (an `any` type's
 *   traits' `Self`, a mapped struct type's own). They are what substitution replaces and what a
 *   walk looking for type parameters, errors or nominal types finds; the graph itself is rebuilt
 *   from them (algebra/recursion/closing.ts), a bound parameter kept as it is. A graph's parts hold
 *   no recursive type: closing a graph copies in the nodes of every graph it reaches.
 */

import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { RecursiveGraph } from './computed-types.ts';
import { functionType } from './function-types.ts';
import type { FunctionType, ParameterKey, Type } from './index.ts';

/** Each graph's parts, which never change: a graph is immutable. */
const graphPartsOf = new WeakMap<RecursiveGraph, readonly Type[]>();

/** Whether each type holds a recursive type at any depth. */
const recursionHeld = new WeakMap<Type, boolean>();

/** What a type built from no other is built from: one array, never written to. */
const noChildren: readonly Type[] = Object.freeze([]);

export type FunctionRole = 'parameter' | 'reference' | 'pack' | 'result' | 'mark' | 'send';

export interface FunctionSlots<Slot> {
  readonly parameters: readonly Slot[];
  readonly pack: Slot | undefined;
  readonly result: Slot;
  readonly qualifiers: readonly Slot[];
}

/** Maps a function's children with their roles, grouped for relations that visit qualifiers first. */
export function functionSlots<Slot>(
  type: FunctionType,
  read: (role: FunctionRole, child: Type) => Slot,
): FunctionSlots<Slot> {
  return {
    parameters: type.parameters.map((slot) =>
      read(slot.reference ? 'reference' : 'parameter', slot.type),
    ),
    pack: type.pack === undefined ? undefined : read('pack', type.pack),
    result: read('result', type.result),
    qualifiers: [read('mark', type.mark), read('send', type.send)],
  };
}

/** The same child order for identity, substitution and positional variance. */
export function orderedSlots<Slot>({
  parameters,
  pack,
  result,
  qualifiers,
}: FunctionSlots<Slot>): readonly Slot[] {
  return [...parameters, ...(pack === undefined ? [] : [pack]), result, ...qualifiers];
}

/** The types a type of each kind is built from, one level down. */
const childrenOf: Handlers<undefined, Type, [], readonly Type[]> = {
  nominal: (_, type) => type.arguments,
  anonymous: (_, type) => type.fields.map((field) => field.type),
  tuple: (_, type) => type.elements,
  function: (_, type) => orderedSlots(functionSlots(type, (_role, child) => child)),
  any: (_, type) => type.constraints.flatMap((constraint) => constraint.arguments),
  union: (_, type) => type.members,
  meet: (_, type) => type.parts,
  difference: (_, type) => [type.of, type.minus],
  associated: (_, type) => [type.of],
  field: (_, type) => [type.of, type.key],
  keys: (_, type) => [type.of],
  mapped: (_, type) => [...type.named.map((field) => field.type), type.keys, type.value],
  match: (_, type) => type.arguments,
  recursive: (_, type) => graphParts(type.graph),
  parameter: (_, type) => (type.within === undefined ? noChildren : [type.within]),
  variable: (_, type) => (type.within === undefined ? noChildren : [type.within]),
  literal: () => noChildren,
  primitive: () => noChildren,
  error: () => noChildren,
};

/** The types `type` is built from, one level down. */
export function typeChildren(type: Type): readonly Type[] {
  return handlerOf(childrenOf, type)(undefined, type);
}

/**
 * `type` with the types it is built from replaced by `children`, given in `typeChildren`'s order,
 * still of its kind, written through no alias: a caller rebuilding a type's structure changes what
 * was written. A recursive type is rebuilt from its parts by closing its graph again, and a union
 * by its constructor (../algebra/index.ts `unionOf`), which normalizes it, not here.
 */
export function withTypeChildren(type: Type, children: readonly Type[]): Type {
  const rebuilt = withChildrenAsWritten(type, children);
  return rebuilt.alias === undefined ? rebuilt : { ...rebuilt, alias: undefined };
}

/**
 * `type` with the types it is built from replaced by `children`, in `typeChildren`'s order, still
 * of its kind and written through the alias it was: the one rebuild of a type from its parts, which
 * substitution's `mapParts` (../parts/type-parts.ts) and `withTypeChildren` both take. A field's
 * `declared` type stays as it was declared, before any substitution (index.ts, `FieldMember`).
 */
export function withChildrenAsWritten(type: Type, children: readonly Type[]): Type {
  let next = 0;
  const child = (): Type => {
    next += 1;
    return children[next - 1] ?? unreachable('A type was rebuilt from fewer parts.');
  };
  return handlerOf(partsTaken, type)(child, type);
}

/** A type of each kind rebuilt from its parts, each taken from `child` in `typeChildren`'s order. */
const partsTaken: Handlers<() => Type, Type, [], Type> = {
  anonymous: (child, type) => ({
    ...type,
    fields: type.fields.map((field) => ({ ...field, type: child() })),
  }),
  function: (child, type) => {
    const parameters = type.parameters.map((parameter) => ({ ...parameter, type: child() }));
    const pack = type.pack === undefined ? undefined : child();
    return functionType({
      ...type,
      parameters,
      pack,
      result: child(),
      mark: child(),
      send: child(),
    });
  },
  any: (child, type) => ({
    ...type,
    constraints: type.constraints.map((constraint) => ({
      ...constraint,
      arguments: constraint.arguments.map(child),
    })),
  }),
  mapped: (child, type) => ({
    ...type,
    named: type.named.map((field) => ({ ...field, type: child() })),
    keys: child(),
    value: child(),
  }),
  recursive: () => unreachable('A recursive type is rebuilt by closing its graph.'),
  nominal: (child, type) => ({ ...type, arguments: type.arguments.map(child) }),
  match: (child, type) => ({ ...type, arguments: type.arguments.map(child) }),
  tuple: (child, type) => ({ ...type, elements: type.elements.map(child) }),
  union: () => unreachable('A union is rebuilt by its constructor, which normalizes it.'),
  meet: (child, type) => ({ ...type, parts: type.parts.map(child) }),
  difference: (child, type) => ({ ...type, of: child(), minus: child() }),
  associated: (child, type) => ({ ...type, of: child() }),
  keys: (child, type) => ({ ...type, of: child() }),
  field: (child, type) => ({ ...type, of: child(), key: child() }),
  parameter: (child, type) => (type.within === undefined ? type : { ...type, within: child() }),
  variable: (child, type) => (type.within === undefined ? type : { ...type, within: child() }),
  literal: (_, type) => type,
  primitive: (_, type) => type,
  error: (_, type) => type,
};

/** The parts of `graph` (the banner), in the order its nodes' bodies hold them. */
export function graphParts(graph: RecursiveGraph): readonly Type[] {
  return memo(graphPartsOf, graph, () => {
    const parts: Type[] = [];
    const visit = (type: Type, bound: ReadonlySet<ParameterKey>): void => {
      const place = graphPlaceOf(type, graph, bound);
      if (place === 'part') {
        parts.push(type);
      } else if (place === 'built') {
        const inner = boundWithin(type, bound);
        for (const child of typeChildren(type)) {
          visit(child, inner);
        }
      }
    };
    for (const body of graph.nodes) {
      const bound = boundWithin(body, new Set());
      for (const child of typeChildren(body)) {
        visit(child, bound);
      }
    }
    return parts;
  });
}

/**
 * What `type`, inside a body of `graph` under binders binding `bound`, is there (the banner): one
 * of its parts, a node of it, a bound parameter, or a type built from these.
 */
export function graphPlaceOf(
  type: Type,
  graph: RecursiveGraph,
  bound: ReadonlySet<ParameterKey>,
): 'part' | 'node' | 'bound' | 'built' {
  if (type.kind === 'recursive' && type.graph === graph) {
    return 'node';
  }
  if (type.kind === 'parameter' && bound.has(type.declaration)) {
    return 'bound';
  }
  return namesNodeOf(type, graph) || mentionsAnyOf(type, bound) ? 'built' : 'part';
}

/** The parameters bound inside `type`: `bound`, and those `type` binds for its parts. */
export function boundWithin(
  type: Type,
  bound: ReadonlySet<ParameterKey>,
): ReadonlySet<ParameterKey> {
  const own = boundParameters(type);
  return own.length === 0 ? bound : new Set([...bound, ...own]);
}

/**
 * The parameters `type` binds for its parts: an `any` type's traits' `Self`, a mapped type's own.
 */
export function boundParameters(type: Type): readonly ParameterKey[] {
  switch (type.kind) {
    case 'any':
      return type.constraints.map((constraint) => constraint.trait);
    case 'mapped':
      return [type.parameter];
    default:
      return [];
  }
}

/** Whether `type` is, or is built from, a node of `graph`. */
export function namesNodeOf(type: Type, graph: RecursiveGraph): boolean {
  if (type.kind === 'recursive') {
    return type.graph === graph;
  }
  return typeChildren(type).some((child) => namesNodeOf(child, graph));
}

/** Whether `type` is, or is built from, one of the parameters `keys`. */
function mentionsAnyOf(type: Type, keys: ReadonlySet<ParameterKey>): boolean {
  if (keys.size === 0) {
    return false;
  }
  if (type.kind === 'parameter' && keys.has(type.declaration)) {
    return true;
  }
  return typeChildren(type).some((child) => mentionsAnyOf(child, keys));
}

/**
 * Whether `type` is, or is built from, a recursive type (§4.6). A type built from no other, most
 * of those asked, answers without a lookup: the memo's lookups were most of what asking cost.
 */
export function holdsRecursion(type: Type): boolean {
  if (type.kind === 'recursive') {
    return true;
  }
  if (isLeafType(type)) {
    return false;
  }
  return memo(recursionHeld, type, () => typeChildren(type).some(holdsRecursion));
}

/** Whether `type` is built from no other type. */
export function isLeafType(type: Type): boolean {
  return typeChildren(type).length === 0;
}
