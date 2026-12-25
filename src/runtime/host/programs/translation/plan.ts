/**
 * How what one program's snapshots name is found in another (docs/arch/runtime.md, "Snapshots"):
 * each instance, type and row of the older program's legend, by key or name, in the running one's.
 *
 * - **An instance by its key.** A function value of an entry several instances share, with no
 *   dictionary saying which it is, is found only where the running program has every one of them,
 *   and runs them all alike: any less would guess. Only reading an older snapshot leaves such a
 *   value, where the running program makes none of that function: code making a function value
 *   gives each instance its dictionary (lowering/tables/folding/function-values.ts).
 * - **A closure's captures by name,** a type change refused: the values carry no type to tell.
 * - **A row's fields by name:** one of another type is refused, one left out has no place, and one
 *   added holds what its declaration gives it (`defaults`), else `none` where its type admits it.
 * - **A type gaining a disposable, or losing its last, is as any other:** reading a snapshot back
 *   counts its holders by the running program's types.
 * - **What has no counterpart** is an `Unmapped`, saying what by its name; a snapshot not holding it
 *   never asks.
 * - Kept per pair of legends, so the instances of one upgrade are planned once.
 */

import { encodeJson } from '../../../../definition/formats/codec.ts';
import { type ClosureTarget, renumbered } from '../../../../definition/references.ts';
import type { Legend, LegendRow } from '../../../../definition/run/legend.ts';
import type { DictionaryId, FunctionId, TypeId } from '../../../../definition/table-ids.ts';
import type { FieldsEntry } from '../../../../definition/tables/instance-reference.ts';
import { type TypeReference, typeReference } from '../../../../definition/tables/types.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { Refusal } from '../../../refusal.ts';
import { Unmapped } from './unmapped.ts';

/** An instance in the running program: what a closure of it runs, and how it carries its captures. */
export interface InstancePlan {
  readonly runs: ClosureTarget;
  readonly name: string;
  /** Which of the older closure's captures each of its own is, in its order. */
  readonly captures: readonly number[];
  /** The older closure's captures it carries no more. */
  readonly left: readonly number[];
  /** Whether its code is the older one's, so a frame of that may go on in it. */
  readonly unchanged: boolean;
}

/** What a field of a row holds: an older value's field, `none`, or what its declaration gives. */
export type FieldPlan =
  | { readonly kind: 'field'; readonly from: number }
  | { readonly kind: 'none'; readonly type: TypeId; readonly variant: number }
  | { readonly kind: 'default' };

/** A row in the running program. */
export interface RowPlan {
  /** Its position among its type's variants; 0 for a struct's one row. */
  readonly row: number;
  readonly fields: readonly FieldPlan[];
  /** The older row's fields it has no more. */
  readonly left: readonly number[];
  /** The type's name, or the variant's with it. */
  readonly name: string;
  /** What computes its `default` fields. */
  readonly defaults: FieldsEntry | undefined;
  /** Whether it holds the older row's fields, each where it stood. */
  readonly unchanged: boolean;
}

/** What tells one instance's closures apart from another's of the same entry. */
interface Member {
  readonly key: bigint;
  readonly captures: readonly TypeReference[];
}

/** An instance of the running program, by its key. */
interface Counterpart extends Member {
  readonly runs: ClosureTarget;
}

export class LegendPlan {
  readonly #from: Legend;
  readonly #to: Legend;
  /** The running program's instances and types, by key. */
  readonly #instances: ReadonlyMap<bigint, Counterpart>;
  readonly #types: ReadonlyMap<bigint, TypeId>;
  readonly #planned = new Map<string, InstancePlan | Unmapped>();
  readonly #rows = new Map<string, RowPlan | Unmapped>();

  /** Older `from` in the running `to`. */
  constructor(from: Legend, to: Legend) {
    this.#from = from;
    this.#to = to;
    this.#instances = instancesByKey(to);
    this.#types = new Map(to.types.map(({ key }, index) => [key, index]));
  }

  /** What `target`, an older closure's, is. */
  instance(target: ClosureTarget): InstancePlan | Unmapped {
    const { function: entry, dictionary } = target;
    return memo(this.#planned, `${String(entry)}/${String(dictionary)}`, () =>
      this.#instance(target),
    );
  }

  /** What a closure of the older instance `dictionary` runs. */
  targetOf(dictionary: DictionaryId): ClosureTarget {
    return { function: at(this.#from.dictionaries, dictionary).function, dictionary };
  }

  #instance({ function: entry, dictionary }: ClosureTarget): InstancePlan | Unmapped {
    const older = at(this.#from.functions, entry);
    const instance = dictionary === undefined ? undefined : at(this.#from.dictionaries, dictionary);
    const members =
      instance === undefined
        ? membersOf(older)
        : [{ key: instance.key, captures: instance.captures ?? [] }];
    const found = members.flatMap((member) => {
      const counterpart = this.#instances.get(member.key);
      return counterpart === undefined ? [] : [{ member, counterpart }];
    });
    const [first] = found;
    if (first === undefined || found.length < members.length) {
      return new Unmapped(`function ${older.name}`);
    }
    const { runs } = first.counterpart;
    if (found.some(({ counterpart }) => !sameTarget(counterpart.runs, runs))) {
      return new Unmapped(`function ${older.name}, whose instances run apart now`);
    }
    const names = (older.captures ?? []).map(({ name }) => name);
    const captures = this.#captures(older.name, names, found);
    if (captures instanceof Unmapped) {
      return captures;
    }
    const { fingerprint } = instance ?? older;
    const now =
      runs.dictionary === undefined
        ? at(this.#to.functions, runs.function)
        : at(this.#to.dictionaries, runs.dictionary);
    return {
      runs,
      name: older.name,
      captures,
      left: [...names.keys()].filter((position) => !captures.includes(position)),
      unchanged: fingerprint !== undefined && fingerprint === now.fingerprint,
    };
  }

  /**
   * Which of `names`, what a closure of the older function `of` carries, each capture of the
   * running one is, typed alike in every instance `found`.
   */
  #captures(
    of: string,
    names: readonly string[],
    found: readonly { readonly member: Member; readonly counterpart: Counterpart }[],
  ): readonly number[] | Unmapped {
    const entry = found[0]?.counterpart.runs.function;
    const now = entry === undefined ? [] : (at(this.#to.functions, entry).captures ?? []);
    const from = now.map(({ name }) => names.indexOf(name));
    const lost = now.findIndex(
      (_, position) =>
        !found.every(({ member, counterpart }) =>
          this.#sameType(member.captures[from[position] ?? -1], counterpart.captures[position]),
        ),
    );
    if (lost < 0) {
      return from;
    }
    const why = from[lost] === -1 ? '' : ', of another type now';
    return new Unmapped(`'${at(now, lost).name}', which function ${of} captures${why}`);
  }

  /** The type entry the older `type` is. */
  type(type: TypeId): TypeId | Unmapped {
    const older = at(this.#from.types, type);
    const found = this.#types.get(older.key);
    return found === undefined || at(this.#to.types, found).kind !== older.kind
      ? new Unmapped(`type ${older.name}`)
      : found;
  }

  /** Whether a value of the older `type` may reach a disposable, in its own program or this one. */
  disposable(type: TypeId): boolean {
    const older = at(this.#from.types, type);
    const now = this.#types.get(older.key);
    return older.disposable || (now !== undefined && at(this.#to.types, now).disposable);
  }

  /** The struct a cell of the older shared struct `type` holds. */
  sharedValue(type: TypeId): TypeId | Unmapped {
    const found = this.type(type);
    return found instanceof Unmapped
      ? found
      : (at(this.#to.types, found).value ??
          new Unmapped(`type ${at(this.#from.types, type).name}, a shared struct`));
  }

  /** What row `row` of the older `type`, a struct's one or a variant, is, its type having one. */
  row(type: TypeId, row: number): RowPlan | Unmapped {
    return memo(this.#rows, `${String(type)}.${String(row)}`, () => this.#row(type, row));
  }

  #row(type: TypeId, position: number): RowPlan | Unmapped {
    const found = this.type(type);
    if (found instanceof Unmapped) {
      return found;
    }
    const older = at(this.#from.types, type);
    const olderRow = at(older.rows, position);
    const { rows } = at(this.#to.types, found);
    const now = rows.findIndex(({ name }) => name === olderRow.name);
    const nowRow = rows[now];
    if (nowRow === undefined) {
      return new Unmapped(`variant ${olderRow.name} of type ${older.name}`);
    }
    const label = olderRow.name === '' ? older.name : `${older.name}.${olderRow.name}`;
    const fields: FieldPlan[] = [];
    for (const [position_, field] of nowRow.fields.entries()) {
      const planned = this.#field(olderRow, nowRow, position_);
      if (planned === undefined) {
        const had = olderRow.fields.some(({ name }) => name === field.name);
        const why = had ? 'whose type changed' : 'which has no default';
        return new Unmapped(`field '${field.name}' of ${label}, ${why}`);
      }
      fields.push(planned);
    }
    const kept = new Set(fields.flatMap((each) => (each.kind === 'field' ? [each.from] : [])));
    return {
      row: now,
      name: label,
      fields,
      left: [...olderRow.fields.keys()].filter((each) => !kept.has(each)),
      defaults: nowRow.defaults,
      unchanged:
        fields.length === olderRow.fields.length &&
        fields.every((each, at_) => each.kind === 'field' && each.from === at_),
    };
  }

  /** What field `position` of the running `now` holds of a value of `older`; undefined for nothing. */
  #field(older: LegendRow, now: LegendRow, position: number): FieldPlan | undefined {
    const field = at(now.fields, position);
    const from = older.fields.findIndex(({ name }) => name === field.name);
    if (from >= 0) {
      return this.#sameType(older.fields[from]?.type, field.type)
        ? { kind: 'field', from }
        : undefined;
    }
    if (now.defaults?.fields.some((each) => each.at === position && each.hasDefault) === true) {
      return { kind: 'default' };
    }
    const { type } = field;
    const none = type.kind === 'named' ? this.#to.types[type.type]?.none : undefined;
    return type.kind === 'named' && none !== undefined
      ? { kind: 'none', type: type.type, variant: none }
      : undefined;
  }

  /** Whether the context constant `name` is kept; not where the running program makes none. */
  contextConstant(name: string): boolean | Unmapped {
    const typeIn = ({ contextConstants }: Legend) =>
      contextConstants.find((each) => each.name === name)?.type;
    const now = typeIn(this.#to);
    if (now === undefined) {
      return false;
    }
    return (
      this.#sameType(typeIn(this.#from), now) ||
      new Unmapped(`context constant ${name}, of another type now`)
    );
  }

  /**
   * The label of the running `park` a frame of `runs` is at, standing at the older `entry`'s
   * `label`, and which of the registers kept there each register it keeps is.
   */
  park(
    entry: FunctionId,
    label: number,
    { runs, name }: InstancePlan,
  ): { readonly at: number; readonly keeps: readonly number[] } | Unmapped {
    const older = at(this.#from.functions, entry).parks?.find((park) => park.at === label);
    if (older === undefined) {
      throw unfit(`a frame of ${name} at ${String(label)}, where none stands`);
    }
    const now = at(this.#to.functions, runs.function).parks?.find(
      ({ site }) => site === older.site,
    );
    if (now === undefined) {
      return new Unmapped(`the wait at ${older.site} in function ${name}`);
    }
    const keeps = now.keeps.map((key) => older.keeps.indexOf(key));
    const missing = now.keeps.find((_, position) => keeps[position] === -1);
    return missing === undefined
      ? { at: now.at, keeps }
      : new Unmapped(`${missing}, which the wait at ${older.site} in function ${name} keeps`);
  }

  /** Whether `older` is `now`, once each entry it names is the running program's of its key. */
  #sameType(older: TypeReference | undefined, now: TypeReference | undefined): boolean {
    if (older === undefined || now === undefined) {
      return false;
    }
    const type = (id: TypeId) => this.#types.get(at(this.#from.types, id).key) ?? noType;
    return encodeJson(renumbered(typeReference, older, { type })) === encodeJson(now);
  }
}

/** What a type the running program lacks is numbered: as none of its own is. */
const noType = -1;

const plans = new WeakMap<Legend, WeakMap<Legend, LegendPlan>>();

/** The plan reading `from`'s snapshots in `to`; kept per pair. */
export function planBetween(from: Legend, to: Legend): LegendPlan {
  return memo(
    memo(plans, from, () => new WeakMap<Legend, LegendPlan>()),
    to,
    () => new LegendPlan(from, to),
  );
}

/** Each instance of `legend`'s program by its key: a dictionary's, or one of an entry with none. */
function instancesByKey(legend: Legend): ReadonlyMap<bigint, Counterpart> {
  const { functions, dictionaries } = legend;
  const shared = new Set(dictionaries.map((each) => each.function));
  return new Map([
    ...functions.flatMap((entry, index) =>
      shared.has(index)
        ? []
        : membersOf(entry).map(
            (member) => [member.key, { ...member, runs: { function: index } }] as const,
          ),
    ),
    ...dictionaries.map(
      ({ key, function: entry, captures = [] }, dictionary) =>
        [key, { key, captures, runs: { function: entry, dictionary } }] as const,
    ),
  ]);
}

/** The instances `entry`, with no dictionary, runs as. */
function membersOf({
  key,
  captures = [],
  sharing = [],
}: Legend['functions'][number]): readonly Member[] {
  return [{ key, captures: captures.map(({ type }) => type) }, ...sharing];
}

function sameTarget(first: ClosureTarget, second: ClosureTarget): boolean {
  return first.function === second.function && first.dictionary === second.dictionary;
}

/** The entry at `index`; a snapshot naming one its own program never had doesn't fit it. */
function at<T>(entries: readonly T[], index: number): T {
  const entry = entries[index];
  if (entry === undefined) {
    throw unfit(`entry ${String(index)} of ${String(entries.length)}`);
  }
  return entry;
}

function unfit(what: string): Refusal {
  return new Refusal('snapshotMismatch', `The snapshot names ${what}.`);
}
