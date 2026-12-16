/**
 * What a start may call: the functions some run of it may execute, at any depth, and the externs
 * among them, of which a host approves its own for the start (its interface's `calls`, §17.3).
 * A start's run is what it starts, by origin: the instances it spawns and the jobs it delegates are
 * of it; another start's resumed in the same activation are not.
 *
 * - **Calls, never names.** An entry's references are walked by its table's schema (./nodes.ts),
 *   less those that only name what a function value runs, which their schema tells (a closure
 *   value's, a `closure`'s instance, a start's target, the job server: ../../references.ts); a
 *   dictionary's instance item, which no schema says how its entry reads, by the operand table's
 *   reads of its slot, as a closure of `own`, which names no entry.
 * - **What may run as a function value** (`namedIn`) is what the table entries and the program's
 *   purpose name, never a start's target: `runtime.keyOf` reads it, and nothing runs it as a value.
 * - **A function value may run wherever one is called.** One start may store it in state (a
 *   `Shared`, a context constant, a snapshot) and another call it, so which values reach a call is
 *   no question of one start; following them is a whole-program points-to analysis. So every
 *   instance the Definition names (`namedIn`) may run where a function value is called: a value
 *   call, a rebound call, or a native given a function it may call (`invoked`). Sound and coarse:
 *   filtering by function type was rejected, since a conversion keeping a value's layout changes
 *   its static type with no wrapper between, which would make the filter unsound.
 * - **Letting go of a function value runs its captures' disposers**, found by their runtime type,
 *   which nothing static names where the value goes (./disposers.ts).
 * - **A delegated job is the delegator's**, run by the job server, which `_jobServer` gives live
 *   code as a value, so its schema names it, and is reached where the delegator's run calls a value.
 */

import { compareOrdered } from '../../../foundation/language/values/order.ts';
import { nodesReachedFrom } from '../../../foundation/structures/graphs/reachable.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { type Dictionary, isSlot } from '../../tables/dictionaries.ts';
import type { CodeFunction, FunctionDefinition } from '../../tables/functions.ts';
import { type Definition, purpose, start } from '../../tables/index.ts';
import { instanceReference } from '../../tables/instance-reference.ts';
import { capturedTypesIn, holdsErasedDisposers } from './disposers.ts';
import {
  entryAt,
  type Node,
  type NodeReference,
  nodesOf,
  operandsIn,
  partsOf,
  referencesOf,
  runOf,
  schemas,
  startKeyed,
  type Table,
} from './nodes.ts';

/** What running an entry may run next, and the instances it names as function values. */
interface EntryCalls {
  readonly callees: readonly Node[];
  readonly named: readonly Node[];
  /** Whether it calls a function value: one of those any entry names may run there. */
  readonly callsValues: boolean;
}

/** The functions a run of a start keyed one of `keys` may execute, by index. */
function calledFromStarts(definition: Definition, keys: readonly string[]): ReadonlySet<number> {
  const roots = keys.flatMap((key) => calledOf(referencesOf(start, startKeyed(definition, key))));
  const callees = (node: Node) => callsOf(definition, node).callees;
  const joins: readonly Join[] = [
    {
      applies: (node) => callsOf(definition, node).callsValues,
      nodes: () => namedIn(definition),
    },
    {
      applies: (node) => holdsErasedDisposers(definition, node),
      nodes: () => capturedTypesIn(definition),
    },
  ];
  const reached = joinedReach(nodesReachedFrom(roots, callees), joins, callees);
  return new Set(
    [...reached].flatMap((node) => {
      const [table, index] = partsOf(node);
      return table === 'functions' ? [index] : [];
    }),
  );
}

/** What a run may run beyond its call edges once a node it reaches makes it apply (the banner). */
interface Join {
  readonly applies: (node: Node) => boolean;
  readonly nodes: () => Iterable<Node>;
}

/** `reached`, and what each of `joins` adds once it applies, which may make another apply. */
function joinedReach(
  reached: ReadonlySet<Node>,
  joins: readonly Join[],
  callees: (node: Node) => readonly Node[],
): ReadonlySet<Node> {
  const due = joins.filter((join) => [...reached].some(join.applies));
  if (due.length === 0) {
    return reached;
  }
  const joined = nodesReachedFrom(
    [...reached, ...due.flatMap((join) => [...join.nodes()])],
    callees,
  );
  return joinedReach(
    joined,
    joins.filter((join) => !due.includes(join)),
    callees,
  );
}

/** The keys of the externs a run of a start keyed one of `keys` may call. */
export function calledExterns(
  definition: Definition,
  keys: readonly string[],
): ReadonlySet<string> {
  return new Set(
    [...calledFromStarts(definition, keys)].flatMap((index) => {
      const entry = entryAt(definition, 'functions', index);
      return entry.kind === 'extern' ? [entry.key] : [];
    }),
  );
}

/** The keys of the host's externs a run of the start keyed `key` may call, sorted. */
export function calledHostExterns(definition: Definition, key: string): string[] {
  return [...calledFromStarts(definition, [key])]
    .flatMap((index) => hostExternKey(entryAt(definition, 'functions', index)))
    .sort(compareOrdered);
}

/** The keys of the host's externs `definition` holds. */
export function heldHostExterns(definition: Definition): ReadonlySet<string> {
  return new Set(definition.functions.flatMap(hostExternKey));
}

/** `entry`'s key if it is a host extern, as a list of none or one. */
function hostExternKey(entry: Definition['functions'][number]): string[] {
  return entry.kind === 'extern' && entry.host !== undefined ? [entry.key] : [];
}

const namedCaches = new WeakMap<Definition, ReadonlySet<Node>>();

/** Every instance `definition` names as a function value: what a call of one may run. */
function namedIn(definition: Definition): ReadonlySet<Node> {
  return memo(namedCaches, definition, () => {
    const nodes = (Object.keys(entryCalls) as Table[]).flatMap((table) =>
      definition[table].map((_, index) => `${table}:${index}` as const),
    );
    return new Set([
      ...nodes.flatMap((node) => callsOf(definition, node).named),
      ...namedOf(referencesOf(purpose, definition.purpose)),
    ]);
  });
}

const callCaches = new WeakMap<Definition, Map<Node, EntryCalls>>();

function callsOf(definition: Definition, node: Node): EntryCalls {
  const cache = memo(callCaches, definition, () => new Map<Node, EntryCalls>());
  return memo(cache, node, () => {
    const [table, index] = partsOf(node);
    return entryCalls[table](definition, index);
  });
}

/** What running each table's entry at an index may run, and what it names. */
const entryCalls: { readonly [T in Table]: (definition: Definition, index: number) => EntryCalls } =
  {
    functions: (definition, index) => {
      const entry = entryAt(definition, 'functions', index);
      return entry.kind === 'code'
        ? codeCalls(definition, entry, index)
        : { ...ofReferences(schemas.functions, entry), callsValues: invokes(entry) };
    },
    types: (definition, index) => ofReferences(schemas.types, entryAt(definition, 'types', index)),
    constants: (definition, index) =>
      ofReferences(schemas.constants, entryAt(definition, 'constants', index)),
    dictionaries: (definition, index) =>
      dictionaryCalls(definition, entryAt(definition, 'dictionaries', index)),
  };

/** An entry whose references say alone what it calls and names, calling no value. */
function ofReferences(schema: Parameters<typeof referencesOf>[0], entry: unknown): EntryCalls {
  const references = referencesOf(schema, entry);
  return { callees: calledOf(references), named: namedOf(references), callsValues: false };
}

/** Whether an extern's native may call a function it is given. */
function invokes(entry: FunctionDefinition): boolean {
  return entry.kind === 'extern' && entry.parameters.some(({ invoked }) => invoked === true);
}

/**
 * What running the code entry `index` may run: what its frame and instructions refer to, an
 * instance it calls among them, one it names (by the operand table) not.
 */
function codeCalls(definition: Definition, entry: CodeFunction, index: number): EntryCalls {
  const operands = operandsIn(entry);
  const references = referencesOf(schemas.functions, runOf(entry));
  // A closure of `own` names no entry the schema walk sees: the operand table tells it.
  const own = operands.some(({ named }) => named.some(({ kind }) => kind === 'own'));
  return {
    callees: calledOf(references),
    named: [...namedOf(references), ...(own ? instancesOf(definition, index) : [])],
    callsValues: operands.some(({ callsValue }) => callsValue),
  };
}

/** Every instance of the entry `index`: a closure of `own` may run it as any of them. */
function instancesOf(definition: Definition, index: number): readonly Node[] {
  return [
    `functions:${index}`,
    ...definition.dictionaries.flatMap((each, at) =>
      each.function === index ? [`dictionaries:${at}` as const] : [],
    ),
  ];
}

/**
 * What a call of `dictionary`'s instance may run: its entry, and each item's references but an
 * instance its entry reads only to name it.
 */
function dictionaryCalls(definition: Definition, dictionary: Dictionary): EntryCalls {
  const entry = entryAt(definition, 'functions', dictionary.function);
  const roles = entry.kind === 'code' ? slotRolesOf(entry) : noRoles;
  const items = dictionary.items.flatMap((item, slot) =>
    (item.kind === 'passes' ? item.items : [item]).map((each) => ({ slot, item: each })),
  );
  const named = items.filter(({ slot, item }) => item.kind === 'instance' && roles.named.has(slot));
  const called = items.filter(
    ({ slot, item }) =>
      item.kind !== 'instance' || !roles.named.has(slot) || roles.called.has(slot),
  );
  return {
    callees: calledOf(
      referencesOf(schemas.dictionaries, { ...dictionary, items: called.map(({ item }) => item) }),
    ),
    named: named.flatMap(({ item }) =>
      item.kind === 'instance' ? nodesOf(referencesOf(instanceReference, item.instance)) : [],
    ),
    callsValues: false,
  };
}

interface SlotRoles {
  readonly called: ReadonlySet<number>;
  readonly named: ReadonlySet<number>;
}

const noRoles: SlotRoles = { called: new Set(), named: new Set() };

/** The slots `entry`'s code reads an instance from to call it, and those to name it. */
function slotRolesOf(entry: CodeFunction): SlotRoles {
  const operands = operandsIn(entry);
  const slots = (role: 'called' | 'named') =>
    new Set(operands.flatMap((each) => each[role].filter(isSlot).map(({ slot }) => slot)));
  return { called: slots('called'), named: slots('named') };
}

function calledOf(references: readonly NodeReference[]): readonly Node[] {
  return references.flatMap(({ node, naming }) => (naming ? [] : [node]));
}

function namedOf(references: readonly NodeReference[]): readonly Node[] {
  return references.flatMap(({ node, naming }) => (naming ? [node] : []));
}
