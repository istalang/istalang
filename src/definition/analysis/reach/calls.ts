/**
 * What a start may call: the functions some run of it may execute, at any depth, and the externs
 * among them, of which a host approves its own for the start (its interface's `calls`, §17.3).
 * A start's run is what it starts, by origin: the instances it spawns and the jobs it delegates are
 * of it; another start's resumed in the same activation are not.
 *
 * - **Calls, never names.** An entry's references are walked by its table's schema (./nodes.ts),
 *   less those that only name what a function value runs: a table's are told by their schema (a
 *   closure value's, a start's target), an instruction's by the operand table (a `closure`'s
 *   instance), and a dictionary's instance item by how its entry reads the slot.
 * - **A function value may run wherever one is called.** One start may store it in state (a
 *   `Shared`, a context constant, a snapshot) and another call it, so which values reach a call is
 *   no question of one start; following them is a whole-program points-to analysis. So every
 *   instance the Definition names (`namedIn`) may run where a function value is called: a value
 *   call, a rebound call, or a native given a function it may call (`invoked`). Sound and coarse:
 *   filtering by function type was rejected, since a conversion keeping a value's layout changes
 *   its static type with no wrapper between, which would make the filter unsound.
 * - **Letting go of a function value runs its captures' disposers**, found by their runtime type,
 *   which nothing static names where the value goes. Where a start's code holds a value that may
 *   carry a function reaching a disposable (`reachesDisposable`, at any depth), every type a closure
 *   is made capturing (`capturedTypesIn`) may run there. Read where each closure is made, since a
 *   shared entry's registers hold one member's types (lowering/tables/folding/); a closure a shared
 *   entry makes captures what its frame or its dictionaries name. Rooting them, or every type's
 *   `dispose`, in every start was rejected: the prelude's waits dispose by calling what waits, so
 *   every start would call every value. An `any` value needs none: its type names every variant,
 *   and a constant's closure is never let go.
 * - **A delegated job is the delegator's**, run by the job server, which `_jobServer` gives live
 *   code as a value, so it is named, and is reached where the delegator's run calls a value.
 */

import { compareOrdered } from '../../../foundation/language/values/order.ts';
import { nodesReachedFrom } from '../../../foundation/structures/graphs/reachable.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import {
  instruction as instructionSchema,
  type Operands,
  operandsOf,
} from '../../instructions/instruction.ts';
import { type Dictionary, instanceOperand, isSlot } from '../../tables/dictionaries.ts';
import type { CodeFunction, FunctionDefinition } from '../../tables/functions.ts';
import { type Definition, start } from '../../tables/index.ts';
import { instanceReference } from '../../tables/instance-reference.ts';
import { type TypeDefinition, type TypeReference, typeReference } from '../../tables/types.ts';
import {
  entryAt,
  type Node,
  type NodeReference,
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
export function calledFromStarts(
  definition: Definition,
  keys: readonly string[],
): ReadonlySet<number> {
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

/** The keys of the externs, among `held`, a run of the start keyed `key` may call, sorted. */
export function calledHostExterns(
  definition: Definition,
  key: string,
  held: ReadonlySet<string>,
): string[] {
  return [...calledExterns(definition, [key])]
    .filter((each) => held.has(each))
    .sort(compareOrdered);
}

const capturedCaches = new WeakMap<Definition, readonly Node[]>();

/** Every type a closure is made capturing a value of, whose disposer letting it go runs (the banner). */
function capturedTypesIn(definition: Definition): readonly Node[] {
  return memo(capturedCaches, definition, () => {
    const shared = new Set(definition.dictionaries.map((each) => each.function));
    return definition.functions.flatMap((entry, index) => {
      if (entry.kind !== 'code') {
        return [];
      }
      const captures = operandsIn(entry)
        .filter(({ named }) => named.length > 0)
        .flatMap(({ moved }) => moved);
      if (captures.length === 0) {
        return [];
      }
      const framed = captures.flatMap((register) =>
        calledOf(referencesOf(typeReference, entry.registers[register]?.type, ['type'])),
      );
      const ofDictionaries = shared.has(index)
        ? definition.dictionaries.flatMap((each) =>
            each.function === index
              ? calledOf(referencesOf(schemas.dictionaries, each, ['type']))
              : [],
          )
        : [];
      return [...framed, ...ofDictionaries];
    });
  });
}

/** Whether `node`'s code holds a value letting go of which may run a disposer no static reference names. */
function holdsErasedDisposers(definition: Definition, node: Node): boolean {
  const [table, index] = partsOf(node);
  const entry = table === 'functions' ? entryAt(definition, table, index) : undefined;
  return (
    entry?.kind === 'code' &&
    entry.registers.some(({ type }) => mayCarryDisposingFunction(definition, type))
  );
}

const carryingCaches = new WeakMap<Definition, Map<number, boolean>>();

/**
 * Whether a value of `type` may carry a function value reaching a disposable, at any depth: in a
 * field, a variant, a shared value or a type argument (an `Array`'s items).
 */
function mayCarryDisposingFunction(definition: Definition, type: TypeReference): boolean {
  switch (type.kind) {
    case 'function':
      return type.reachesDisposable;
    case 'tuple':
      return type.elements.some((element) => mayCarryDisposingFunction(definition, element));
    case 'named': {
      const cache = memo(carryingCaches, definition, () => new Map<number, boolean>());
      const known = cache.get(type.type);
      if (known !== undefined) {
        return known;
      }
      // A type met again on its own path carries nothing more than it does where first met.
      cache.set(type.type, false);
      const carries = partsOfType(entryAt(definition, 'types', type.type)).some((part) =>
        mayCarryDisposingFunction(definition, part),
      );
      cache.set(type.type, carries);
      return carries;
    }
    case 'primitive':
    case 'reference':
      return false;
    default: {
      const unhandled: never = type;
      return unhandled;
    }
  }
}

/** What a value of `entry`'s type holds: its arguments, and its fields, variants' or shared value. */
function partsOfType(entry: TypeDefinition): readonly TypeReference[] {
  const own = ((): readonly TypeReference[] => {
    switch (entry.kind) {
      case 'struct':
        return entry.fields.map(({ type }) => type);
      case 'enum':
        return entry.variants.flatMap(({ fields }) => fields.map(({ type }) => type));
      case 'shared':
        return [{ kind: 'named', type: entry.value }];
      case 'alias':
        return [entry.type];
      case 'extern':
        return [];
      default: {
        const unhandled: never = entry;
        return unhandled;
      }
    }
  })();
  return [...entry.arguments, ...own];
}

const namedCaches = new WeakMap<Definition, ReadonlySet<Node>>();

/** Every instance `definition` names as a function value: what a call of one may run. */
function namedIn(definition: Definition): ReadonlySet<Node> {
  return memo(namedCaches, definition, () => {
    const { purpose } = definition;
    const nodes = (Object.keys(entryCalls) as Table[]).flatMap((table) =>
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
  const instances = (role: 'called' | 'named') =>
    operands
      .flatMap((each) => each[role])
      .flatMap((operand) => referencesOf(instanceOperand, operand));
  const own = operands.some(({ named }) => named.some(({ kind }) => kind === 'own'));
  return {
    callees: [
      ...calledOf(referencesOf(schemas.functions, { ...runOf(entry), instructions: [] })),
      ...entry.instructions.flatMap((each) =>
        calledOf(referencesOf(instructionSchema, each, ['type', 'constant'])),
      ),
      ...calledOf(instances('called')),
    ],
    named: [...nodesOf(instances('named')), ...(own ? instancesOf(definition, index) : [])],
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

const operandCaches = new WeakMap<CodeFunction, readonly Operands[]>();

/** What each of `entry`'s instructions refers to, read once. */
function operandsIn(entry: CodeFunction): readonly Operands[] {
  return memo(operandCaches, entry, () => entry.instructions.map(operandsOf));
}

function calledOf(references: readonly NodeReference[]): readonly Node[] {
  return references.flatMap(({ node, naming }) => (naming ? [] : [node]));
}

function namedOf(references: readonly NodeReference[]): readonly Node[] {
  return references.flatMap(({ node, naming }) => (naming ? [node] : []));
}

function nodesOf(references: readonly NodeReference[]): readonly Node[] {
  return references.map(({ node }) => node);
}
