/**
 * Optimized entries shared by every program of a process: an entry is optimized once per content,
 * whatever numbers a program gives what it refers to, so the std entries every program reaches,
 * and the programs a sweep or a test file compiles again, are optimized once.
 *
 * - **What the optimizer reads and edits is the key:** the entry's code (mode, parameters,
 *   captures, registers, instructions, spans), never what names it (name, module, span,
 *   annotations, body), which it only carries. Edits (definition/tables/code-edits.ts) change only
 *   registers, instructions and spans, so those are what the cache keeps; an entry asking takes
 *   them over and keeps its own name.
 * - **A numbering of its own:** the code, and every type it reaches through the types it names,
 *   are renumbered in the order a walk meets their references (definition/references.ts), so equal
 *   code of two programs is one key, and what the cache keeps is numbered back the asking program's
 *   way. That is sound because optimizing commutes with renumbering: the result depends on the
 *   entry and the types alone (index.ts), never on what number a table gives anything
 *   (optimizer.test.ts holds it as a property).
 * - **The types reached are part of the key**, transitively: what the optimizer reads of a type,
 *   whether its values are owned and whether they reach a disposable, may read the types it holds.
 * - **The key is the parts' JSON**, with the numbers JSON can't tell apart (bigints, non-finite
 *   floats, -0) tagged. Two orders of one object's keys are two keys: a miss, never a wrong hit.
 * - **Bounded:** past a bound the entry used least recently is let go of. The std's entries and a
 *   sweep's repeats fit well under it, so a process compiling many programs holds a bounded set.
 *
 * Rejected:
 * - Canonical JSON of the parts' encoded form (formats/codec.ts over `z.encode`): exact whatever
 *   order keys were built in, but it costs about as much as the optimizing it saves.
 * - Keeping the optimized form beside each kept std entry, in the kept-entries cache's numbering
 *   (lowering/tables/std/): folding, which runs after an entry is kept, may still change a
 *   program's copy, and only std entries would be shared, never a recompiled program's own.
 */

import { LRUCache } from 'lru-cache';
import { type ReferenceKind, type Renumbering, renumbered } from '../../definition/references.ts';
import { type CodeFunction, codeFunction } from '../../definition/tables/functions.ts';
import { type RunType, runType } from '../../definition/tables/types.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';

/** An optimization of one code entry, its types `types`. */
export type EntryOptimizer = (code: CodeFunction, types: readonly RunType[]) => CodeFunction;

/** What of an entry the optimizer reads (the banner). */
const codeSchema = codeFunction.pick({
  mode: true,
  parameters: true,
  captures: true,
  wrapping: true,
  registers: true,
  instructions: true,
  spans: true,
});

/** What of an entry the optimizer edits (the banner). */
const editedSchema = codeFunction.pick({ registers: true, instructions: true, spans: true });

type Edited = Pick<CodeFunction, 'registers' | 'instructions' | 'spans'>;

const tableKinds: readonly ReferenceKind[] = [
  'function',
  'type',
  'constant',
  'module',
  'dictionary',
];

/** How many optimized entries a process keeps (the banner). */
const kept = 4096;

/** `optimizer`, each entry optimized once per content in this process (the banner). */
export function sharedAcrossPrograms(optimizer: EntryOptimizer): EntryOptimizer {
  const optimized = new LRUCache<string, Edited>({ max: kept });
  return (entry, types) => {
    const numbering = new CanonicalNumbering();
    const code = codeOf(entry);
    const canonicalCode = renumbered(codeSchema, code, numbering.forward);
    const canonicalTypes = typesReached(numbering, types, entry.name);
    const key = JSON.stringify([canonicalCode, canonicalTypes], exactly);
    const edited =
      optimized.get(key) ??
      editedOf(optimizer({ ...entry, ...canonicalCode }, canonicalTypes), optimized, key);
    return { ...entry, ...renumbered(editedSchema, edited, numbering.backward) };
  };
}

/** What of `entry` the optimizer reads, absent optional parts left absent. */
function codeOf({
  mode,
  parameters,
  captures,
  wrapping,
  registers,
  instructions,
  spans,
}: CodeFunction) {
  const code = { mode, parameters, captures, registers, instructions, spans };
  return wrapping === undefined ? code : { ...code, wrapping };
}

/** What the optimizer edited of `result`, kept under `key`. */
function editedOf(result: CodeFunction, cache: LRUCache<string, Edited>, key: string): Edited {
  const edited = {
    registers: result.registers,
    instructions: result.instructions,
    spans: result.spans,
  };
  cache.set(key, edited);
  return edited;
}

/**
 * The types `numbering` has met, each renumbered its way, in the order of their new numbers.
 * Renumbering a type may meet more types, each numbered next, so the loop reaches them all.
 */
function typesReached(
  numbering: CanonicalNumbering,
  types: readonly RunType[],
  name: string,
): readonly RunType[] {
  const reached: RunType[] = [];
  for (let next = 0; next < numbering.count('type'); next += 1) {
    const original = numbering.original('type', next);
    const type =
      types[original] ?? unreachable(`${name} names type ${String(original)}, out of its table.`);
    reached.push(renumbered(runType, type, numbering.forward));
  }
  return reached;
}

/** `item`, tagged where JSON would write two numbers alike (the banner). */
function exactly(_key: string, item: unknown): unknown {
  if (typeof item === 'bigint') {
    return { bigint: item.toString() };
  }
  if (typeof item === 'number' && (!Number.isFinite(item) || Object.is(item, -0))) {
    return { float: Object.is(item, -0) ? '-0' : String(item) };
  }
  return item;
}

/** One table's numbers as first met, both ways. */
interface KindNumbers {
  readonly canonical: Map<number, number>;
  readonly originals: number[];
}

/** Each table's numbers as first met, both ways. */
class CanonicalNumbering {
  readonly #kinds = new Map<ReferenceKind, KindNumbers>();

  /** Gives each number met its canonical one, the next of its kind the first time. */
  readonly forward: Renumbering = Object.fromEntries(
    tableKinds.map((kind) => [kind, (id: number) => this.#numbered(kind, id)]),
  );

  /** Gives each canonical number back the original it stands for. */
  readonly backward: Renumbering = Object.fromEntries(
    tableKinds.map((kind) => [kind, (id: number) => this.original(kind, id)]),
  );

  count(kind: ReferenceKind): number {
    return this.#of(kind).originals.length;
  }

  original(kind: ReferenceKind, canonical: number): number {
    return (
      this.#of(kind).originals[canonical] ??
      unreachable(
        `The optimizer made up ${kind} ${String(canonical)}, which its entry never named.`,
      )
    );
  }

  #numbered(kind: ReferenceKind, id: number): number {
    const { canonical, originals } = this.#of(kind);
    return memo(canonical, id, () => originals.push(id) - 1);
  }

  #of(kind: ReferenceKind): KindNumbers {
    return memo(this.#kinds, kind, () => ({ canonical: new Map(), originals: [] }));
  }
}
