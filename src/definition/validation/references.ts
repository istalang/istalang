/**
 * Where a Definition's tables refer to each other outside code (index.ts checks code's operands):
 * every index lands in its table, and no constant or annotation holds a handle, which names a heap
 * object of a running instance (../values/values.ts).
 *
 * - What each place holds is listed apart from how it is checked: a table's entries name their
 *   places (`Held`), and one check reads them all.
 * - An entry named with no dictionary (an instance reference's `entry`, a closure carrying none) is
 *   one no instances share: a shared entry reads its dictionary from the closure it runs as, so one
 *   called without it would take a real argument for it (a shared extern's native, last).
 * - Bytes are read without their zod schema (../definition.ts), so an index may be negative too.
 * - Values are walked on a stack of their own: a constant nests as deep as a value may.
 */

import { pushAll } from '../../foundation/structures/collections/stack.ts';
import { type Dictionary, type DictionaryItem, isSlot } from '../tables/dictionaries.ts';
import type { FunctionDefinition, SignatureType } from '../tables/functions.ts';
import type { Definition } from '../tables/index.ts';
import type { InstanceReference } from '../tables/instance-reference.ts';
import { typesIn } from '../tables/type-facts.ts';
import type { Field, TypeDefinition, TypeReference } from '../tables/types.ts';
import { type CompositeValue, childValues, isComposite, type Value } from '../values/values.ts';

type Table = 'type' | 'function' | 'module' | 'constant' | 'dictionary';

/** An index into one of the tables. */
interface Index {
  readonly table: Table;
  readonly index: number;
}

/** What one place in the tables holds: an index into a table, a type, or a value. */
type Held =
  | ({ readonly kind: 'index' } & Index)
  | { readonly kind: 'entry'; readonly function: number }
  | { readonly kind: 'type'; readonly type: TypeReference }
  | { readonly kind: 'value'; readonly value: Value };

/** A place in the tables, named for an issue, and what it holds. */
interface Holding {
  readonly where: string;
  readonly held: Held;
}

/** The issue of `index` outside a table of `size` (`of` names it), or undefined where it lands. */
export function outsideIssue(
  what: string,
  index: number,
  size: number,
  of = 'table',
): string | undefined {
  return index < 0 || index >= size
    ? `${what} ${String(index)} is outside the ${of}'s ${String(size)}.`
    : undefined;
}

/** The entries instances share: those a dictionary is of (definition.md, "Dictionaries"). */
export function sharedEntriesOf({ dictionaries }: Definition): ReadonlySet<number> {
  return new Set(dictionaries.map((each) => each.function));
}

/** The issue of naming entry `index` with no dictionary, where instances share it. */
export function sharedEntryIssue(index: number, shared: ReadonlySet<number>): string | undefined {
  return shared.has(index)
    ? `function ${String(index)} is shared by instances, named without a dictionary.`
    : undefined;
}

/** Every way `definition`'s tables break the rules above, each naming where; `shared` its shared entries. */
export function referenceIssues(
  definition: Definition,
  shared: ReadonlySet<number>,
): readonly string[] {
  const sizes: Record<Table, number> = {
    type: definition.types.length,
    function: definition.functions.length,
    module: definition.modules.length,
    constant: definition.constants.length,
    dictionary: definition.dictionaries.length,
  };
  const outside = ({ table, index }: Index) => outsideIssue(table, index, sizes[table]);
  const issuesOf = (held: Held): readonly (string | undefined)[] => {
    switch (held.kind) {
      case 'index':
        return [outside(held)];
      case 'entry':
        return [
          outside({ table: 'function', index: held.function }),
          sharedEntryIssue(held.function, shared),
        ];
      case 'type':
        return typesIn(held.type).map((index) => outside({ table: 'type', index }));
      case 'value':
        return valueIssues(held.value, {
          outside,
          dictionaries: definition.dictionaries,
          shared,
        });
      default: {
        const unhandled: never = held;
        return unhandled;
      }
    }
  };
  return holdingsOf(definition).flatMap(({ where, held }) =>
    issuesOf(held).flatMap((issue) => (issue === undefined ? [] : [`${where}: ${issue}`])),
  );
}

function holdingsOf(definition: Definition): readonly Holding[] {
  return [
    ...definition.types.flatMap((entry, at) =>
      typeHoldings(entry, `type ${String(at)} (${entry.name})`),
    ),
    ...definition.functions.flatMap((entry, at) =>
      functionHoldings(entry, `function ${String(at)} (${entry.name})`),
    ),
    ...definition.constants.map((value, at) => valueAt(`constant ${String(at)}`, value)),
    ...definition.dictionaries.flatMap((entry, at) =>
      dictionaryHoldings(entry, `dictionary ${String(at)}`),
    ),
    ...definition.starts.flatMap((start) => [
      ...functionAt(`start ${start.key}`, start.function),
      ...instanceAt(`start ${start.key}'s target`, start.target),
      ...instanceAt(`start ${start.key}'s encoding`, start.encode),
    ]),
  ];
}

function dictionaryHoldings({ function: shared, items }: Dictionary, where: string): Holding[] {
  return [
    ...functionAt(`${where} function`, shared),
    ...items.flatMap((item, slot) => itemHoldings(item, `${where} slot ${String(slot)}`)),
  ];
}

/** What `item`, at `at`, refers to: a pass's items each. */
function itemHoldings(item: DictionaryItem, at: string): readonly Holding[] {
  switch (item.kind) {
    case 'type':
      return [indexAt(at, 'type', item.type)];
    case 'constant':
      return [indexAt(at, 'constant', item.constant)];
    case 'instance':
      return instanceAt(at, item.instance);
    case 'signatureType':
      return [typeAt(at, item.type)];
    case 'passes':
      return item.items.flatMap((passed, pass) =>
        itemHoldings(passed, `${at} pass ${String(pass)}`),
      );
    case 'variant':
    case 'targets':
    case 'placement':
    case 'field':
      return [];
    default: {
      const unhandled: never = item;
      return unhandled;
    }
  }
}

function typeHoldings(entry: TypeDefinition, where: string): readonly Holding[] {
  const declared = entry.arguments.map((type) => typeAt(`${where} argument`, type));
  switch (entry.kind) {
    case 'struct':
      return [...declared, ...fieldHoldings(entry.fields, where)];
    case 'enum':
      return [
        ...declared,
        ...entry.variants.flatMap(({ name, fields }) =>
          fieldHoldings(fields, `${where} variant ${name}`),
        ),
      ];
    case 'shared':
      return [
        ...declared,
        indexAt(`${where} value`, 'type', entry.value),
        ...instanceAt(`${where} dispose`, entry.dispose),
      ];
    case 'extern':
      return [
        ...declared,
        ...instanceAt(`${where} dispose`, entry.dispose),
        ...instanceAt(`${where} encoder`, entry.encoder),
      ];
    case 'alias':
      return [...declared, typeAt(`${where} aliased`, entry.type)];
    default: {
      const unhandled: never = entry;
      return unhandled;
    }
  }
}

function fieldHoldings(fields: readonly Field[], owner: string): readonly Holding[] {
  return fields.flatMap(({ name, type, annotations }) => [
    typeAt(`${owner} field ${name}`, type),
    ...annotations.map((value) => valueAt(`${owner} field ${name} annotation`, value)),
  ]);
}

function functionHoldings(entry: FunctionDefinition, where: string): readonly Holding[] {
  const common = [
    indexAt(`${where} module`, 'module', entry.module),
    ...functionAt(`${where} body`, entry.body),
    ...entry.annotations.map((value) => valueAt(`${where} annotation`, value)),
  ] as const;
  return entry.kind === 'code'
    ? [
        ...common,
        ...entry.registers.map(({ type }, at) => typeAt(`${where} register ${String(at)}`, type)),
      ]
    : [
        ...common,
        ...entry.parameters.flatMap(({ type }) => signatureTypeAt(`${where} parameter`, type)),
        ...signatureTypeAt(`${where} result`, entry.result),
      ];
}

/** A type an extern's signature names, where it names one rather than reading its dictionary. */
function signatureTypeAt(where: string, type: SignatureType): readonly Holding[] {
  return isSlot(type) ? [] : [typeAt(where, type)];
}

function typeAt(where: string, type: TypeReference): Holding {
  return { where, held: { kind: 'type', type } };
}

function valueAt(where: string, value: Value): Holding {
  return { where, held: { kind: 'value', value } };
}

function indexAt(where: string, table: Table, index: number): Holding {
  return { where, held: { kind: 'index', table, index } };
}

function functionAt(where: string, index: number | undefined): readonly Holding[] {
  return index === undefined ? [] : [indexAt(where, 'function', index)];
}

/** The entry or the dictionary an instance reference names. */
function instanceAt(where: string, instance: InstanceReference | undefined): readonly Holding[] {
  switch (instance?.kind) {
    case undefined:
      return [];
    case 'entry':
      return [{ where, held: { kind: 'entry', function: instance.function } }];
    case 'instance':
      return [indexAt(`${where} dictionary`, 'dictionary', instance.dictionary)];
    default: {
      const unhandled: never = instance;
      return unhandled;
    }
  }
}

/**
 * What checking a value reads: `outside` for its indices, the dictionaries its closures carry, and
 * the entries a closure carrying none may not run.
 */
interface ValueScope {
  readonly outside: (index: Index) => string | undefined;
  readonly dictionaries: readonly Dictionary[];
  readonly shared: ReadonlySet<number>;
}

/** What `value` holds at any depth that breaks the rules above. */
function valueIssues(value: Value, scope: ValueScope): readonly (string | undefined)[] {
  const issues: (string | undefined)[] = [];
  const pending: Value[] = [value];
  for (let part = pending.pop(); part !== undefined; part = pending.pop()) {
    if (isComposite(part)) {
      issues.push(...ownIssues(part, scope));
      pushAll(pending, childValues(part));
    }
  }
  return issues;
}

/**
 * What `part` itself holds that breaks the rules above, its parts apart: a closure's entry, which
 * it keeps beside its dictionary to be called directly (definition.md, "Dictionaries"), is the
 * dictionary's own, and one carrying no dictionary runs an entry no instances share.
 */
function ownIssues(
  part: CompositeValue,
  { outside, dictionaries, shared }: ValueScope,
): readonly (string | undefined)[] {
  switch (part.kind) {
    case 'struct':
    case 'variant':
    case 'extern':
      return [outside({ table: 'type', index: part.type })];
    case 'closure': {
      const { function: entry, dictionary } = part;
      if (dictionary === undefined) {
        return [outside({ table: 'function', index: entry }), sharedEntryIssue(entry, shared)];
      }
      const runs = dictionaries[dictionary]?.function;
      return [
        outside({ table: 'dictionary', index: dictionary }),
        runs === undefined || runs === entry
          ? undefined
          : `runs function ${String(entry)}, carrying dictionary ${String(dictionary)} of function ${String(runs)}.`,
      ];
    }
    case 'handle':
      return [`holds a handle, to object ${String(part.object)}.`];
    default:
      return [];
  }
}
