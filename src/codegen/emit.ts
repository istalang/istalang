/**
 * A Definition as JavaScript (docs/arch/codegen.md): every code entry a function, run by the run
 * (src/runtime) over its tables, holding what the run would otherwise read of them.
 *
 * - **One text, two wrappers.** `emitProgram` gives the body of a function of the run, `rt`,
 *   returning the program's entries; a host in process makes it with `new Function`
 *   (runtime/run/compiled/in-process.ts), and `ista build` writes it as a function of its module
 *   (build/built-module.ts). Nothing else differs.
 * - The body takes the run's helpers into locals once, and binds each extern to its native,
 *   `x<i>`, through the run, which knows the natives table and the host's externs, with the
 *   extern's signature, so the run reads none from a table.
 * - Constants that are primitives are written inline; any other is a local, `k<i>`, made once per
 *   run and never changed in place (literal.ts). Dictionaries' instances and items are locals too,
 *   `I` and `D` (dictionaries.ts).
 * - Emitting is one pass over the IR, cheap beside checking and lowering, so nothing is cached.
 */

import { makesInstances } from '../definition/analysis/instance-makers.ts';
import { externSignatureOf, readsDictionary } from '../definition/tables/extern-signature.ts';
import type { ExternFunction } from '../definition/tables/functions.ts';
import type { Definition } from '../definition/tables/index.ts';
import {
  closureCallHelper,
  directCallArities,
  plainArityOf,
  runsOnFrames,
} from './calling-convention.ts';
import { dictionaryTableLines } from './dictionaries.ts';
import { type EmittedEntry, emitEntry } from './entry.ts';
import { constantLines, literal } from './literal.ts';
import { type LineFrame, lineFrameOf, type ProgramDebug, sourcesOf } from './program-debug.ts';
import type { RegisterNaming } from './registers/names.ts';

/**
 * The helpers the body takes into locals, by the part of the run (runtime/run/run.ts) holding them;
 * `key: local` names a local apart from its key.
 */
const helpers = [
  [
    'rt',
    [
      'equal',
      'contextConstant',
      'makeContextConstant',
      'callValue',
      'start',
      'unreachableHere',
      'fuel',
    ],
  ],
  [
    'rt.closureCalls',
    Array.from({ length: directCallArities + 1 }, (_, count) => closureCallHelper(count)),
  ],
  ['rt.lifetimes', ['hold', 'cloned', 'pin', 'letGo', 'unwound']],
  [
    'rt.builders',
    [
      'tuple',
      'struct',
      'variant',
      'array',
      'closure',
      'mapOf',
      'items',
      'entries',
      'cell',
      'append',
      'appendEntry',
      'intoUnion',
      'literalOf',
    ],
  ],
  [
    'rt.primitives',
    ['nonZero', 'intPower', 'shiftLeft', 'shiftRight', 'floatCompare', 'intFromFloat'],
  ],
  [
    'rt.places',
    ['load', 'storeRegister', 'storeCell', 'storeReference', 'reference', 'lend', 'endLend'],
  ],
  ['rt.transients', ['sharedTransient', 'shareTransient', 'unshareTransient']],
  ['rt.fuel', ['concat']],
  ['rt.instances', ['ofEntry: instance', 'ofDictionaries: instances']],
  ['rt.executions', ['current: currentExecution']],
  ['rt.slots', ['rebound', 'startsHere']],
  ['rt.signals', ['parked: PARKED', 'stopped: STOPPED', 'stop: STOP', 'notRebound: NOT_REBOUND']],
] as const;

/** A program's code: the body of a function of the run, and its debug information. */
export interface EmittedProgram {
  readonly body: string;
  readonly debug: ProgramDebug;
}

/** How a program's code is emitted. */
export interface Emitting {
  /**
   * The order its functions are emitted in, each index once: a test's second build of one
   * Definition takes another (docs/work/done/ir-first/contracts.md), meaning the same.
   */
  readonly order?: readonly number[];
  /**
   * How each entry's registers are named: sharing names, as what runs, unless a reader of the
   * code asks for each by its index (registers/names.ts).
   */
  readonly naming?: RegisterNaming;
}

/** The code of `definition`, emitted as `emitting` says. */
export function emitProgram(
  definition: Definition,
  { order = [...definition.functions.keys()], naming = 'shared' }: Emitting = {},
): EmittedProgram {
  const { functions } = definition;
  const body: string[] = [];
  const lines: (LineFrame | null)[] = [];
  const line = (text: string, frame: LineFrame | null = null) => {
    body.push(text);
    lines.push(frame);
  };
  line('"use strict";');
  line('const site = new Error();');
  for (const [owner, names] of helpers) {
    line(`const { ${names.join(', ')} } = ${owner};`);
  }
  for (const text of constantLines(definition.constants)) {
    line(text);
  }
  for (const text of dictionaryTableLines(definition.dictionaries, definition.constants)) {
    line(text);
  }
  for (const index of order) {
    const entry = functions[index];
    if (entry?.kind === 'extern') {
      line(externBinding(index, entry));
    }
  }
  for (const index of order) {
    const entry = functions[index];
    const emitted = emittedFunction(definition, index, naming);
    emitted?.lines.forEach((text, at) => {
      const instruction = emitted.instructions[at] ?? -1;
      line(
        text,
        entry?.kind === 'code' && instruction >= 0 ? lineFrameOf(entry, index, instruction) : null,
      );
    });
  }
  const entries = functions.map((entry, index) =>
    entry.kind === 'code' ? `f${index}` : `x${index}`,
  );
  const arities = functions.map(plainArityOf);
  line(`return { site, entries: [${entries.join(', ')}], arities: [${arities.join(', ')}] };`);
  return { body: body.join('\n'), debug: { lines, ...sourcesOf(definition) } };
}

/** The JavaScript function of `definition`'s entry `index`; none for an extern. */
export function emittedFunction(
  definition: Definition,
  index: number,
  naming: RegisterNaming,
): EmittedEntry | undefined {
  const { functions, types, constants, dictionaries } = definition;
  const entry = functions[index];
  return entry?.kind === 'code'
    ? emitEntry({
        index,
        entry,
        functions,
        types,
        constants,
        dictionaries,
        onFrames: runsOnFrames(entry),
        typesCells: makesInstances(definition),
        naming,
      })
    : undefined;
}

/**
 * The line binding extern `index`'s native: with its signature, or, where the instances of a generic
 * extern share it, per instance with the signature its closure's dictionary completes (the run's
 * `externSignatureOf`), each type baked bare (dictionaries.ts).
 */
function externBinding(index: number, entry: ExternFunction): string {
  if (!readsDictionary(entry)) {
    return `const x${index} = rt.native(${index}, ${literal(externSignatureOf(entry))});`;
  }
  const signature = literal({ parameters: entry.parameters, result: entry.result });
  return `const x${index} = rt.sharedNative(${index}, ${signature}, (cl, slot) => D[cl.dictionary][slot]);`;
}
