/**
 * Folding (docs/arch/definition.md, "Generics"): lowering compiles every instance concretely, then
 * each class of instances whose code differs only in what a dictionary holds (classes.ts) becomes
 * one shared entry, its least-keyed member's code with a slot where members differ (operands.ts),
 * and a dictionary per member, which a closure of the member's instance carries.
 *
 * - **After lowering, before numbering by key:** the std's kept entries were offered unfolded, and
 *   key order numbers the shared entries and the dictionaries' references like any other.
 * - **Every entry is its class's,** a class of one too, whose instance is its entry with no
 *   dictionary: its code names the instances it calls as a shared entry's does, with nothing
 *   differing to read from a slot.
 * - **Members drop out:** every instance reference outside code names its instance (one walk of
 *   the tables' schema), code names it as it is shared, and the entries left are renumbered over the
 *   gaps, their keys with them.
 * - **A shared entry's name** spells `_` for each part of its members' names they differ in, by the
 *   parts lowering spelled them in (`NameParts`).
 */

import { encodeJson } from '../../../../definition/formats/codec.ts';
import { referencesIn, renumbered } from '../../../../definition/references.ts';
import type { FunctionId } from '../../../../definition/table-ids.ts';
import type {
  Dictionary,
  DictionaryItem,
  SlotRead,
} from '../../../../definition/tables/dictionaries.ts';
import type { FunctionDefinition } from '../../../../definition/tables/functions.ts';
import { type Definition, tables } from '../../../../definition/tables/index.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { NameParts } from '../instances/instance-keys.ts';
import type { ClassesOf, FoldClass } from './classes.ts';
import { type InstanceOf, instancesOf } from './instances.ts';
import { type Sharing, sharedOf } from './operands.ts';

/** A Definition as lowering finished it, before folding and numbering by key. */
export type Unfolded = Omit<Definition, 'functionKeys' | 'dictionaries'>;

/** How lowering numbered the entries: each one's key, and each family member's name in parts. */
export interface EntryNumbering {
  readonly keys: readonly string[];
  readonly nameParts: ReadonlyMap<FunctionId, NameParts>;
}

const unfoldedTables = tables.omit({ functionKeys: true, dictionaries: true });
const foldedTables = tables.omit({ functionKeys: true });

/** `unfolded`, numbered by `numbering`, folded by `classesOf`; the keys of the entries left. */
export function folded(
  unfolded: Unfolded,
  numbering: EntryNumbering,
  classesOf: ClassesOf,
): { readonly definition: Omit<Definition, 'functionKeys'>; readonly keys: readonly string[] } {
  const { keys } = numbering;
  const classes = classesOf({ ...unfolded, keys, unshared: unsharedOf(unfolded) });
  const instances = instancesOf(classes, keys);
  const instanceOf: InstanceOf = (entry) => instances.get(entry) ?? { function: entry };
  const named = renumbered(unfoldedTables, unfolded, {
    instance: ({ function: entry }) => instanceOf(entry),
  });
  const dictionaries: Dictionary[] = [];
  const entries = new Map<FunctionId, FunctionDefinition>();
  for (const members of classes) {
    const [own] = members;
    const { entry, items } = classEntry(named, members, { instanceOf, numbering });
    entries.set(own, entry);
    for (const [at, member] of members.entries()) {
      const instance = instances.get(member);
      if (instance !== undefined) {
        const memberItems = items.map((column) => column[at] ?? unreachable('An item per member.'));
        dictionaries[instance.dictionary] = { function: own, items: memberItems };
      }
    }
  }
  const left = [...entries.keys()].sort((a, b) => a - b);
  const landing = new Map(left.map((index, at) => [index, at]));
  const definition = renumbered(
    foldedTables,
    {
      ...named,
      functions: left.map((index) => entries.get(index) ?? unreachable('An entry per class.')),
      dictionaries,
    },
    { function: (old) => landing.get(old) ?? unreachable(`Function ${String(old)} folded away.`) },
  );
  return { definition, keys: left.map((index) => keys[index] ?? unreachable('A key per entry.')) };
}

/** The entries run with no closure: the starts', and what the purpose names. */
function unsharedOf({ starts, purpose }: Pick<Unfolded, 'starts' | 'purpose'>): Set<FunctionId> {
  const purposed = referencesIn(tables.shape.purpose, purpose).flatMap(({ kind, id }) =>
    kind === 'function' ? [id] : [],
  );
  return new Set([...starts.map((start) => start.function), ...purposed]);
}

/** What making a class's entry reads besides the tables. */
interface ClassScope {
  readonly instanceOf: InstanceOf;
  readonly numbering: EntryNumbering;
}

/** The entry `members` share, and each slot's items, by member. */
function classEntry(
  { functions, types }: Unfolded,
  members: FoldClass,
  { instanceOf, numbering }: ClassScope,
): { readonly entry: FunctionDefinition; readonly items: readonly (readonly DictionaryItem[])[] } {
  const [own] = members;
  const ownEntry = functions[own] ?? unreachable(`No function ${String(own)}.`);
  if (ownEntry.kind !== 'code') {
    return { entry: ownEntry, items: [] };
  }
  const scopes = members.map((index) => {
    const entry = functions[index];
    return entry?.kind === 'code' ? { entry, types, index } : unreachable('Only code folds.');
  });
  const items: (readonly DictionaryItem[])[] = [];
  const slots = new Map<string, SlotRead>();
  const sharing: Sharing = {
    members: scopes,
    instanceOf,
    slot: (column) => memo(slots, encodeJson(column), () => ({ slot: items.push(column) - 1 })),
  };
  const instructions = ownEntry.instructions.map((_, at) =>
    sharedOf(
      scopes.map(({ entry }) => entry.instructions[at] ?? unreachable('Members are alike.')),
      sharing,
    ),
  );
  const name = sharedName(scopes, numbering.nameParts);
  return { entry: { ...ownEntry, name, instructions }, items };
}

/** The name of the entry `members` share: theirs where they spell one, else `_` where they differ. */
function sharedName(
  members: readonly { readonly entry: FunctionDefinition; readonly index: FunctionId }[],
  nameParts: ReadonlyMap<FunctionId, NameParts>,
): string {
  const names = members.map(
    ({ entry }) => entry.name ?? unreachable('Lowering names every entry.'),
  );
  const [first = unreachable('A class has members.')] = names;
  if (names.every((name) => name === first)) {
    return first;
  }
  const spelled = members.map(({ entry, index }) => {
    const parts = nameParts.get(index) ?? unreachable(`${String(entry.name)} is no family's.`);
    return parts.join('') === entry.name
      ? parts
      : unreachable(`${String(entry.name)} isn't spelled by its parts.`);
  });
  const [own = unreachable('A class has members.'), ...others] = spelled;
  if (others.some((parts) => parts.length !== own.length)) {
    unreachable(`The members of ${first} spell their names in parts of their own.`);
  }
  return own.map((part, at) => (others.every((each) => each[at] === part) ? part : '_')).join('');
}
