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
 * - **A fingerprint is an instance's:** each member's goes to its dictionary, and an entry with none
 *   has its members' together, since nothing at run time tells them apart.
 * - **An extern's instances** share its entry with a slot for each type of its signature they differ
 *   in (`sharedExtern`), its dictionary holding the types.
 * - **One slot per distinct column** of a class (`classSlots`), whatever reads it: an operand of its
 *   code or a type of its extern's signature.
 * - **An entry's own items** (what its field loops run at run time read by pass) lead each member's
 *   dictionary, its class's slots after them; such an entry has a dictionary even alone in its class.
 * - **A dictionary only where it is read:** a class whose entry reads no slot, carries no items and
 *   keeps no state per instance has none, its members one instance. A transient is such state, and
 *   so is an ista entry's frame, which a snapshot persists and another build resumes by its own
 *   instance's key and fingerprint. Folding again without them can only make more operands alike,
 *   so it stops once every class left needs its own.
 */

import { encodeJson } from '../../../../definition/formats/codec.ts';
import { keyNumberOf } from '../../../../definition/keys/key-numbers.ts';
import { type ClosureTarget, referencesIn, renumbered } from '../../../../definition/references.ts';
import type { FunctionId } from '../../../../definition/table-ids.ts';
import {
  type Dictionary,
  type DictionaryItem,
  isSlot,
  type SlotRead,
} from '../../../../definition/tables/dictionaries.ts';
import {
  type ExternFunction,
  type FunctionDefinition,
  type SignatureType,
  transientKeysOf,
} from '../../../../definition/tables/functions.ts';
import {
  keyTables,
  rebindsFunctions,
  tables,
  type UnnumberedDefinition,
} from '../../../../definition/tables/index.ts';
import { instanceRunning } from '../../../../definition/tables/instance-reference.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { NameParts } from '../instances/instance-keys.ts';
import type { ClassesOf, FoldClass } from './classes.ts';
import { type InstanceOf, instancesOf } from './instances.ts';
import { sharedOf } from './operands.ts';
import { allAlike, type Sharing } from './sharing.ts';
import { type Unfolded, type UnfoldedFunction, unfoldedTables } from './unfolded.ts';

/** What lowering says of each entry by number: its key, its fingerprint, a family member's name in parts. */
export interface EntryNumbering {
  readonly keys: readonly string[];
  readonly nameParts: ReadonlyMap<FunctionId, NameParts>;
  readonly fingerprints: readonly bigint[];
}

const foldedTables = tables.omit(keyTables);

/** A folded program, and the keys of its entries and of its dictionaries, by their numbers. */
export interface FoldedProgram {
  readonly definition: UnnumberedDefinition;
  readonly keys: readonly string[];
  readonly dictionaryKeys: readonly string[];
}

/** `unfolded`, numbered by `numbering`, folded by `classesOf`; the keys of the entries left. */
export function folded(
  unfolded: Unfolded,
  numbering: EntryNumbering,
  classesOf: ClassesOf,
): FoldedProgram {
  const { keys } = numbering;
  const unshared = unsharedOf(unfolded);
  const rebindable = rebindsFunctions(unfolded.purpose);
  const classes = classesOf({ ...unfolded, keys, unshared, rebindable });
  const carriesItems = (entry: FunctionId) => {
    const definition = unfolded.functions[entry];
    const carries = definition?.kind === 'code' && definition.items !== undefined;
    return carries && unshared.has(entry)
      ? unreachable('An entry run with no closure runs no field loop at run time.')
      : carries;
  };
  let carrying = classes.filter((members) => members.length > 1 || carriesItems(members[0]));
  for (;;) {
    const pass = foldedBy(unfolded, classes, { carrying, numbering });
    const reading = carrying.filter(
      (members) =>
        carriesItems(members[0]) || needsItsDictionary(members, pass.shared.get(members)),
    );
    if (reading.length === carrying.length) {
      return numberedByKey(pass, keys);
    }
    carrying = reading;
  }
}

/** Whether `members`, sharing an entry as `shared` says, each need a dictionary (the banner). */
function needsItsDictionary(members: FoldClass, shared: ClassEntry | undefined): boolean {
  const { entry, items } = shared ?? unreachable('An entry per class.');
  const keepsState =
    entry.kind === 'code' &&
    (transientKeysOf(entry).size > 0 || (members.length > 1 && entry.mode === 'ista'));
  return items.length > 0 || keepsState;
}

/** A folding of `classes`, those `carrying` a dictionary per member. */
interface FoldPass {
  readonly named: Unfolded;
  readonly shared: ReadonlyMap<FoldClass, ClassEntry>;
  readonly dictionaries: Dictionary[];
  /** Each dictionary's key: its member's. */
  readonly dictionaryKeys: string[];
}

function foldedBy(
  unfolded: Unfolded,
  classes: readonly FoldClass[],
  {
    carrying,
    numbering,
  }: { readonly carrying: readonly FoldClass[]; readonly numbering: EntryNumbering },
): FoldPass {
  const instances = instancesOf(carrying);
  const sharedBy = new Map(
    classes.flatMap(([own, ...others]) => others.map((member) => [member, own])),
  );
  const closureOf = (entry: FunctionId): ClosureTarget =>
    instances.get(entry) ?? { function: sharedBy.get(entry) ?? entry };
  const instanceOf: InstanceOf = (entry) => {
    const { function: running, dictionary } = closureOf(entry);
    return instanceRunning(running, dictionary);
  };
  const named = renumbered(unfoldedTables, unfolded, {
    instance: {
      reference: (reference) =>
        reference.kind === 'entry'
          ? instanceOf(reference.function)
          : unreachable('An unfolded program names entries alone.'),
      closure: ({ function: entry }) => closureOf(entry),
    },
  });
  const dictionaries: Dictionary[] = [];
  const dictionaryKeys: string[] = [];
  const shared = new Map<FoldClass, ClassEntry>();
  for (const members of classes) {
    const [own] = members;
    const folding = classEntry(named, members, { instanceOf, numbering });
    const fingerprintOf = (member: FunctionId) =>
      numbering.fingerprints[member] ?? unreachable('A fingerprint per entry.');
    const { fingerprint: _written, ...entry } = folding.entry;
    shared.set(members, {
      ...folding,
      entry: instances.has(own)
        ? entry
        : { ...entry, fingerprint: together(members.map(fingerprintOf)) },
    });
    for (const [at, member] of members.entries()) {
      const instance = instances.get(member);
      if (instance !== undefined) {
        const memberEntry = named.functions[member];
        const ownItems = memberEntry?.kind === 'code' ? (memberEntry.items ?? []) : [];
        const memberItems = folding.items.map(
          (column) => column[at] ?? unreachable('An item per member.'),
        );
        dictionaries[instance.dictionary] = {
          function: own,
          items: [...ownItems, ...memberItems],
          fingerprint: fingerprintOf(member),
        };
        dictionaryKeys[instance.dictionary] =
          numbering.keys[member] ?? unreachable('A key per entry.');
      }
    }
  }
  return { named, shared, dictionaries, dictionaryKeys };
}

/** The fingerprint of instances nothing tells apart: the one's, or all of theirs digested. */
function together(fingerprints: readonly bigint[]): bigint {
  const [only, ...others] = new Set(fingerprints);
  return only !== undefined && others.length === 0 ? only : keyNumberOf(fingerprints.join());
}

/** `pass`'s program, its entries left numbered in order, with `keys`, the keys of the entries left. */
function numberedByKey(
  { named, shared, dictionaries, dictionaryKeys }: FoldPass,
  keys: readonly string[],
): FoldedProgram {
  const entries = new Map([...shared].map(([[own], { entry }]) => [own, entry]));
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
  const entryKeys = left.map((index) => keys[index] ?? unreachable('A key per entry.'));
  return { definition, keys: entryKeys, dictionaryKeys };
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

/** The entry a class's members share, and each slot's items, by member. */
interface ClassEntry {
  readonly entry: FunctionDefinition;
  readonly items: readonly (readonly DictionaryItem[])[];
}

/** The entry `members` share, and each slot's items, by member. */
function classEntry(
  { functions, types }: Unfolded,
  members: FoldClass,
  { instanceOf, numbering }: ClassScope,
): { readonly entry: FunctionDefinition; readonly items: readonly (readonly DictionaryItem[])[] } {
  const [own] = members;
  const ownEntry = functions[own] ?? unreachable(`No function ${String(own)}.`);
  if (ownEntry.kind === 'extern') {
    return sharedExtern(functions, members, numbering);
  }
  const { items: ownItems = [], ...shared } = ownEntry;
  const scopes = members.map((index) => {
    const entry = functions[index];
    return entry?.kind === 'code' ? { entry, types, index } : unreachable('Only code folds.');
  });
  const { items, slot } = classSlots(ownItems.length);
  const sharing: Sharing = { members: scopes, instanceOf, slot, alike: allAlike };
  const instructions = ownEntry.instructions.map((_, at) =>
    sharedOf(
      scopes.map(({ entry }) => entry.instructions[at] ?? unreachable('Members are alike.')),
      sharing,
    ),
  );
  const name = members.length > 1 ? sharedName(scopes, numbering.nameParts) : ownEntry.name;
  return { entry: { ...shared, ...(name === undefined ? {} : { name }), instructions }, items };
}

/**
 * The extern `members` share, its signature reading each type they differ in from a slot, and each
 * slot's items, by member.
 */
function sharedExtern(
  functions: readonly UnfoldedFunction[],
  members: FoldClass,
  numbering: EntryNumbering,
): { readonly entry: FunctionDefinition; readonly items: readonly (readonly DictionaryItem[])[] } {
  const externs = members.map((index) => {
    const entry = functions[index];
    return entry?.kind === 'extern'
      ? { entry, index }
      : unreachable('An extern folds with externs.');
  });
  const [{ entry: own }] = externs as [(typeof externs)[number], ...typeof externs];
  if (externs.length === 1) {
    return { entry: own, items: [] };
  }
  const { items, slot } = classSlots(0);
  const shared = (typeAt: (entry: ExternFunction) => SignatureType): SignatureType => {
    const types = externs.map(({ entry }) => {
      const type = typeAt(entry);
      return isSlot(type) ? unreachable('An unfolded extern names its types.') : type;
    });
    const [first = unreachable('A class has members.')] = types;
    return allAlike(types) ? first : slot(types.map((type) => ({ kind: 'signatureType', type })));
  };
  const parameters = own.parameters.map((_, at) => ({
    type: shared((entry) => entry.parameters[at]?.type ?? unreachable('Members take alike.')),
  }));
  const result = shared((entry) => entry.result);
  const name = sharedName(externs, numbering.nameParts);
  return { entry: { ...own, name, parameters, result }, items };
}

/**
 * A class's slots, after its entry's `owned` items: one per distinct column of items, by member,
 * however many operands read it.
 */
function classSlots(owned: number): {
  readonly items: readonly (readonly DictionaryItem[])[];
  readonly slot: (column: readonly DictionaryItem[]) => SlotRead;
} {
  const items: (readonly DictionaryItem[])[] = [];
  const slots = new Map<string, SlotRead>();
  return {
    items,
    slot: (column) =>
      memo(slots, encodeJson(column), () => ({
        kind: 'slot',
        slot: owned + items.push(column) - 1,
      })),
  };
}

/** The name of the entry `members` share: their name parts joined, `_` for each they differ in. */
function sharedName(
  members: readonly { readonly index: FunctionId }[],
  nameParts: ReadonlyMap<FunctionId, NameParts>,
): string {
  const [own, ...others] = members.map(({ index }) => nameParts.get(index));
  if (own === undefined) {
    return unreachable('A shared entry is a family member, named in parts.');
  }
  if (others.some((each) => each?.length !== own.length)) {
    unreachable('The members of one family spell their names in the same parts.');
  }
  return own.map((part, at) => (others.every((each) => each?.[at] === part) ? part : '_')).join('');
}
