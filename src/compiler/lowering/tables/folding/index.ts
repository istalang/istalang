/**
 * Folding (docs/arch/definition.md, "Generics"): lowering compiles every instance concretely, then
 * each class of instances whose code differs only in what a dictionary holds (classes.ts) becomes
 * one shared entry, its least-keyed member's code with a slot where members differ (operands.ts),
 * and a dictionary per member, which a closure of the member's instance carries.
 *
 * - **After lowering, before numbering by key:** the std's kept entries were offered unfolded, and
 *   key order numbers the shared entries and the dictionaries' references like any other.
 * - **Members drop out:** every reference to one names its instance (instances.ts), and the entries
 *   left are renumbered over the gaps, their keys with them.
 */

import { encodeJson } from '../../../../definition/formats/codec.ts';
import { type Renumbering, renumbered } from '../../../../definition/references.ts';
import type { FunctionId } from '../../../../definition/table-ids.ts';
import type {
  Dictionary,
  DictionaryItem,
  SlotRead,
} from '../../../../definition/tables/dictionaries.ts';
import type { CodeFunction, FunctionDefinition } from '../../../../definition/tables/functions.ts';
import { type Definition, type Purpose, tables } from '../../../../definition/tables/index.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { foldClasses } from './classes.ts';
import { type InstanceOf, instancesOf, typeNaming, valueNaming } from './instances.ts';
import { type Sharing, sharedOf } from './operands.ts';
import { sharedName } from './shared-names.ts';

/** A Definition as lowering finished it, before folding and numbering by key. */
export type Unfolded = Omit<Definition, 'functionKeys' | 'dictionaries'>;

/** `unfolded`, its entries keyed `keys` by index, folded; the keys of the entries left. */
export function folded(
  unfolded: Unfolded,
  keys: readonly string[],
): { readonly definition: Omit<Definition, 'functionKeys'>; readonly keys: readonly string[] } {
  const { functions, types } = unfolded;
  const classes = foldClasses({ functions, types, keys, unshared: unsharedOf(unfolded) });
  const instances = instancesOf(classes, keys);
  const instanceOf: InstanceOf = (entry) => instances.get(entry) ?? { function: entry };
  const dictionaries: Dictionary[] = [];
  const shared = new Map<FunctionId, FunctionDefinition>();
  for (const members of classes) {
    const { entry, items } = sharedEntry(unfolded, members, instanceOf);
    const [own = -1] = members;
    shared.set(own, entry);
    members.forEach((member, at) => {
      const { dictionary } = instances.get(member) ?? unreachable('A member has an instance.');
      const own_ = items.map((column) => column[at] ?? unreachable('An item per member.'));
      dictionaries[dictionary] = { function: own, items: own_ };
    });
  }
  const left = functions.flatMap((entry, index) =>
    instances.get(index)?.function === index || !instances.has(index)
      ? [{ index, entry: naming(shared.get(index) ?? entry, index, unfolded, instanceOf) }]
      : [],
  );
  const landing = new Map(left.map(({ index }, at) => [index, at]));
  const renumbering: Renumbering = {
    function: (old) => landing.get(old) ?? unreachable(`Function ${String(old)} folded away.`),
  };
  const definition = renumbered(
    tables,
    {
      ...unfolded,
      functions: left.map(({ entry }) => entry),
      types: types.map((type) => typeNaming(type, instanceOf)),
      constants: unfolded.constants.map((value) => valueNaming(value, instanceOf)),
      starts: unfolded.starts.map((start) => ({
        ...start,
        encode: instanceOf(start.encode.function),
      })),
      dictionaries,
      functionKeys: [],
    },
    renumbering,
  );
  const { functionKeys: _, ...withoutKeys } = definition;
  return { definition: withoutKeys, keys: left.map(({ index }) => keys[index] ?? '') };
}

/** The entries run with no closure: the starts', and what the purpose names. */
function unsharedOf({ starts, purpose }: Pick<Unfolded, 'starts' | 'purpose'>): Set<FunctionId> {
  const unshared = new Set(starts.map((start) => start.function));
  const noting = (entry: number) => {
    unshared.add(entry);
    return entry;
  };
  renumbered<Purpose>(tables.shape.purpose, purpose, { function: noting });
  return unshared;
}

/** The entry `members` share, and each slot's items, by member. */
function sharedEntry(
  { functions, types }: Unfolded,
  members: readonly FunctionId[],
  instanceOf: InstanceOf,
): { readonly entry: CodeFunction; readonly items: readonly (readonly DictionaryItem[])[] } {
  const scopes = members.map((index) => {
    const entry = functions[index];
    return entry?.kind === 'code' ? { entry, types, index } : unreachable('Only code folds.');
  });
  const [own = unreachable('A class has members.')] = scopes;
  const items: (readonly DictionaryItem[])[] = [];
  const slots = new Map<string, SlotRead>();
  const sharing: Sharing = {
    members: scopes,
    instanceOf,
    slot: (column) => memo(slots, encodeJson(column), () => ({ slot: items.push(column) - 1 })),
  };
  const instructions = own.entry.instructions.map((_, at) =>
    sharedOf(
      scopes.map(({ entry }) => entry.instructions[at] ?? unreachable('Members are alike.')),
      sharing,
    ),
  );
  const name = sharedName(
    scopes.map(({ entry }) => entry.name ?? unreachable('Lowering names every entry.')),
  );
  return { entry: { ...own.entry, name, instructions }, items };
}

/**
 * `entry`, left in the program, naming the instances of the entries it names: a shared entry's code
 * names them already (`sharedEntry`).
 */
function naming(
  entry: FunctionDefinition,
  index: FunctionId,
  { types }: Unfolded,
  instanceOf: InstanceOf,
): FunctionDefinition {
  const annotations = entry.annotations.map((value) => valueNaming(value, instanceOf));
  if (entry.kind !== 'code' || instanceOf(index).dictionary !== undefined) {
    return { ...entry, annotations };
  }
  const sharing: Sharing = {
    members: [{ entry, types, index }],
    instanceOf,
    slot: () => unreachable('One member reads no slot.'),
  };
  const instructions = entry.instructions.map((each) => sharedOf([each], sharing));
  return { ...entry, annotations, instructions };
}
