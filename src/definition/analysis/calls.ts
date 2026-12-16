/**
 * What a start may call: the functions some run of it may execute, at any depth, and the host
 * externs among them, which a host approves for it (its interface's `calls`, §17.3).
 *
 * - **Calls, never names.** An entry's references are walked by its table's schema, as ./reached.ts
 *   walks them, less those naming a function value it doesn't call: a `closure`'s instance (the
 *   operand table says which, ../instructions/instruction.ts), a closure value in a constant, a
 *   dictionary's instance item its entry reads only for a closure, and a start's target, which
 *   `runtime.keyOf` reads and nothing runs.
 * - **A function value may run wherever one is called.** One start may make it and store it in
 *   state (a `Shared`, a context constant, a snapshot) and another call it, so which values reach a
 *   call is no question of one start; following them is a whole-program points-to analysis. So every
 *   instance the Definition names (`namedIn`) may run where a function value is called: a value
 *   call, a rebound call, or a native given a function it may call (`invoked`). Sound and coarse:
 *   filtering by function type was rejected, since a conversion keeping a value's layout changes
 *   its static type with no wrapper between, which would make the filter unsound.
 * - **Every activation serves the program's jobs** (runtime/host/entries/activation.ts), the jobs of
 *   whichever start delegated them: the job server is a root of every start run in a context, and
 *   named, since `_jobServer` gives it to live code's loops as a value.
 */

import { compareOrdered } from '../../foundation/language/values/order.ts';
import { nodesReachedFrom } from '../../foundation/structures/graphs/reachable.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { operandsOf } from '../instructions/instruction.ts';
import { closuresIn } from '../references.ts';
import {
  type Dictionary,
  type DictionaryItem,
  instanceOperand,
  isSlot,
} from '../tables/dictionaries.ts';
import type { CodeFunction } from '../tables/functions.ts';
import { type Definition, type Start, start } from '../tables/index.ts';
import { instanceReference } from '../tables/instance-reference.ts';
import { closure } from '../values/on-disk.ts';
import { type Node, partsOf, referencesOf, runOf, schemas } from './reached.ts';

/** What running an entry may run next, and the instances it names as function values. */
interface EntryCalls {
  readonly callees: readonly Node[];
  readonly named: readonly Node[];
  /** Whether it calls a function value: one of those any entry names may run there. */
  readonly callsValues: boolean;
}

/** The functions a run of a start keyed one of `keys` may execute, by index. */
export function calledFromStarts(
  definition: Definition,
  keys: readonly string[],
): ReadonlySet<number> {
  const roots = keys.flatMap((key) => rootsOf(definition, startKeyed(definition, key)));
  const callees = (node: Node) => callsOf(definition, node).callees;
  let reached = nodesReachedFrom(roots, callees);
  if ([...reached].some((node) => callsOf(definition, node).callsValues)) {
    reached = nodesReachedFrom([...reached, ...namedIn(definition)], callees);
  }
  return new Set(
    [...reached].flatMap((node) => {
      const [table, index] = partsOf(node);
      return table === 'functions' ? [index] : [];
    }),
  );
}

/** The keys of the host's externs `definition` holds. */
export function heldHostExterns(definition: Definition): ReadonlySet<string> {
  return new Set(
    definition.functions.flatMap((entry) =>
      entry.kind === 'extern' && entry.host !== undefined ? [entry.key] : [],
    ),
  );
}

/** The keys of the host externs, among `held`, a run of the start keyed `key` may call, sorted. */
export function calledHostExterns(
  definition: Definition,
  key: string,
  held: ReadonlySet<string>,
): string[] {
  return [...calledFromStarts(definition, [key])]
    .flatMap((index) => {
      const entry = definition.functions[index];
      return entry?.kind === 'extern' && held.has(entry.key) ? [entry.key] : [];
    })
    .sort(compareOrdered);
}

function startKeyed(definition: Definition, key: string): Start {
  const found = definition.starts.find((each) => each.key === key);
  if (found === undefined) {
    throw new Error(`No start is keyed ${key}.`);
  }
  return found;
}

/** What a run of `found` calls first: its entries, and the job server where it runs in a context. */
function rootsOf({ purpose }: Definition, found: Start): readonly Node[] {
  const serving =
    found.runs === 'context' && purpose.kind === 'program' && purpose.jobServer !== undefined
      ? [`functions:${purpose.jobServer}` as const]
      : [];
  return [...without(referencesOf(start, found), [`functions:${found.target}`]), ...serving];
}

const namedCaches = new WeakMap<Definition, ReadonlySet<Node>>();

/** Every instance `definition` names as a function value: what a call of one may run. */
function namedIn(definition: Definition): ReadonlySet<Node> {
  return memo(namedCaches, definition, () => {
    const { purpose } = definition;
    const nodes = (['functions', 'types', 'constants', 'dictionaries'] as const).flatMap((table) =>
      definition[table].map((_, index) => `${table}:${index}` as const),
    );
    return new Set([
      ...nodes.flatMap((node) => callsOf(definition, node).named),
      ...(purpose.kind === 'program' && purpose.jobServer !== undefined
        ? [`functions:${purpose.jobServer}` as const]
        : []),
    ]);
  });
}

const callCaches = new WeakMap<Definition, Map<Node, EntryCalls>>();

function callsOf(definition: Definition, node: Node): EntryCalls {
  const cache = memo(callCaches, definition, () => new Map<Node, EntryCalls>());
  return memo(cache, node, () => {
    const [table, index] = partsOf(node);
    switch (table) {
      case 'functions': {
        const entry = definition.functions[index];
        if (entry?.kind === 'code') {
          return codeCalls(definition, entry, index);
        }
        const references = referencesOf(schemas.functions, entry);
        const invokes = entry?.parameters.some(({ invoked }) => invoked === true) ?? false;
        return { callees: references, named: [], callsValues: invokes };
      }
      case 'constants': {
        const constant = definition.constants[index];
        const named = closuresIn(schemas.constants, constant).flatMap((target) =>
          referencesOf(closure, target),
        );
        const references = referencesOf(schemas.constants, constant);
        return { callees: without(references, named), named, callsValues: false };
      }
      case 'dictionaries':
        return dictionaryCalls(definition, definition.dictionaries[index]);
      case 'types':
        return {
          callees: referencesOf(schemas.types, definition.types[index]),
          named: [],
          callsValues: false,
        };
      default: {
        const unhandled: never = table;
        return unhandled;
      }
    }
  });
}

function codeCalls(definition: Definition, entry: CodeFunction, index: number): EntryCalls {
  const operands = entry.instructions.map(operandsOf);
  const namedOperands = operands.flatMap(({ named }) => named);
  const unnamed = namedOperands.flatMap((operand) => referencesOf(instanceOperand, operand));
  return {
    callees: without(referencesOf(schemas.functions, runOf(entry)), unnamed),
    named: [
      ...unnamed,
      ...(namedOperands.some(({ kind }) => kind === 'own') ? ownInstances(definition, index) : []),
    ],
    callsValues: operands.some(({ callsValue }) => callsValue),
  };
}

/** Every instance of the entry `index`: a closure of `own` may run it as any of them. */
function ownInstances(definition: Definition, index: number): readonly Node[] {
  return [
    `functions:${index}`,
    ...definition.dictionaries.flatMap((each, at) =>
      each.function === index ? [`dictionaries:${at}` as const] : [],
    ),
  ];
}

/**
 * What a call of `dictionary`'s instance may run: its entry, and each item's references but an
 * instance its entry reads only for a closure, which it names.
 */
function dictionaryCalls(definition: Definition, dictionary: Dictionary | undefined): EntryCalls {
  if (dictionary === undefined) {
    return { callees: [], named: [], callsValues: false };
  }
  const entry = definition.functions[dictionary.function];
  const roles = entry?.kind === 'code' ? slotRolesOf(entry) : undefined;
  const items = dictionary.items.flatMap((item, slot) =>
    (item.kind === 'passes' ? item.items : [item]).map((each) => ({ slot, item: each })),
  );
  const namedOnly = ({ slot, item }: SlotItem) =>
    item.kind === 'instance' && roles?.named.has(slot) === true && !roles.called.has(slot);
  const called = items.filter((each) => !namedOnly(each)).map(({ item }) => item);
  return {
    callees: referencesOf(schemas.dictionaries, { ...dictionary, items: called }),
    named: items.flatMap(({ slot, item }) =>
      item.kind === 'instance' && roles?.named.has(slot) === true
        ? referencesOf(instanceReference, item.instance)
        : [],
    ),
    callsValues: false,
  };
}

interface SlotItem {
  readonly slot: number;
  readonly item: DictionaryItem;
}

interface SlotRoles {
  readonly called: ReadonlySet<number>;
  readonly named: ReadonlySet<number>;
}

const slotRoleCaches = new WeakMap<CodeFunction, SlotRoles>();

/** The slots `entry`'s code reads an instance from to call it, and those to name it. */
function slotRolesOf(entry: CodeFunction): SlotRoles {
  return memo(slotRoleCaches, entry, () => {
    const operands = entry.instructions.map(operandsOf);
    const slots = (role: 'called' | 'named') =>
      new Set(operands.flatMap((each) => each[role].filter(isSlot).map(({ slot }) => slot)));
    return { called: slots('called'), named: slots('named') };
  });
}

/** `nodes` less one of each of `removed`, which `nodes` lists as often or more. */
function without(nodes: readonly Node[], removed: readonly Node[]): readonly Node[] {
  const left = new Map<Node, number>();
  for (const node of removed) {
    left.set(node, (left.get(node) ?? 0) + 1);
  }
  return nodes.filter((node) => {
    const count = left.get(node) ?? 0;
    if (count === 0) {
      return true;
    }
    left.set(node, count - 1);
    return false;
  });
}
