/**
 * The fingerprints (docs/work/stable-persistence/design.md §2) of the ista entries no source was
 * written for: code lowering built with no body behind it (functions/code/code-entry.ts). Such an
 * entry is what lowering wrote: its instructions, its registers and what they name, every
 * reference by its key, and each type it reaches as laid out.
 *
 * - **Not by the toolchain's version,** which would refuse such a frame on every upgrade: only a
 *   toolchain writing the entry otherwise, whose register numbers key its frames, changes it.
 * - **Never where it stands or what labels it** (`placed`), which an edit elsewhere moves.
 * - **An `any` type is its key alone:** its variants are what the program converts into it, which
 *   says nothing of an entry holding one.
 *
 * Read of the finished tables, before folding shares entries: a kept std entry (../std/) is
 * fingerprinted in each program as any other.
 */

import { z } from 'zod';
import { encodeJson } from '../../../../definition/formats/codec.ts';
import { keyNumberOf } from '../../../../definition/keys/key-numbers.ts';
import { type Renumbering, renumbered } from '../../../../definition/references.ts';
import type { TypeId } from '../../../../definition/table-ids.ts';
import { typeDefinition } from '../../../../definition/tables/types.ts';
import { value } from '../../../../definition/values/on-disk.ts';
import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import { FirstMetNumbering } from '../../../../foundation/structures/first-met.ts';
import { nodesReachedFrom } from '../../../../foundation/structures/graphs/reachable.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { type Unfolded, type UnfoldedCode, unfoldedFunction } from '../folding/unfolded.ts';

/** How lowering keyed what its tables hold, by index. */
interface TableKeys {
  readonly functions: readonly string[];
  readonly types: readonly string[];
  /** Whether the type entry at an index is an `any` type's. */
  readonly isAny: (index: TypeId) => boolean;
}

/** A part of a program with its references by key, and the types it refers to. */
interface Spelled {
  readonly text: string;
  readonly types: readonly TypeId[];
}

/**
 * The fingerprint of each of `tables`' functions running as ista code: its source's where it has
 * one, else as lowered; undefined for any other.
 */
export function fingerprintsOf(tables: Unfolded, keys: TableKeys): readonly (bigint | undefined)[] {
  const types = new Map<TypeId, Spelled>();
  const typeOf = (index: TypeId) =>
    memo(types, index, () => {
      const key = at(keys.types, index);
      if (keys.isAny(index)) {
        return { text: key, types: [] };
      }
      const laidOut = spelled(typeDefinition, at(tables.types, index), { tables, keys });
      return { ...laidOut, text: `${key} ${laidOut.text}` };
    });
  const asLowered = (entry: UnfoldedCode) => {
    const own = spelled(unfoldedFunction, { ...entry, ...placed }, { tables, keys });
    const reached = [...nodesReachedFrom(own.types, (index) => typeOf(index).types)];
    const texts = reached.map((index) => typeOf(index).text).sort(compareOrdered);
    return keyNumberOf(JSON.stringify([own.text, ...texts]));
  };
  return tables.functions.map((entry) =>
    entry.kind === 'code' && entry.mode === 'ista'
      ? (entry.fingerprint ?? asLowered(entry))
      : undefined,
  );
}

/** What labels and places an entry, blanked: no part of what its code does. */
const placed: Pick<UnfoldedCode, 'name' | 'module' | 'span' | 'spans' | 'annotations'> = {
  name: '',
  module: 0,
  span: { start: 0, end: 0 },
  spans: [],
  annotations: [],
};

/** `part`, of `schema`, as text naming what it refers to by key, in the order it is met. */
function spelled<Part>(
  schema: z.ZodType<Part>,
  part: Part,
  { tables, keys }: { readonly tables: Unfolded; readonly keys: TableKeys },
): Spelled {
  const named = new FirstMetNumbering<string>();
  const types = new Set<TypeId>();
  const naming: Renumbering = {
    function: (index) => named.numberOf(`fn ${at(keys.functions, index)}`),
    type: (index) => {
      types.add(index);
      return named.numberOf(`type ${at(keys.types, index)}`);
    },
    module: (index) => named.numberOf(`module ${at(tables.modules, index).id}`),
  };
  const constant = (index: number) => {
    const contents = renumbered(value, tables.constants[index] ?? null, naming);
    return named.numberOf(`constant ${encodeJson(z.encode(value, contents))}`);
  };
  const text = encodeJson(renumbered(schema, part, { ...naming, constant }));
  const names = Array.from({ length: named.count }, (_, number) => named.keyOf(number));
  return { text: JSON.stringify([text, names]), types: [...types] };
}

function at<T>(entries: readonly T[], index: number): T {
  return entries[index] ?? unreachable(`Nothing is numbered ${String(index)}.`);
}
