/**
 * A Definition never shows what was met first: a program compiles alike whatever the process
 * numbered, lowered and kept before it. Held by one twin of each program's compile, made with
 * everything it could show turned round at once, a compile of its own for each costing the sweep one
 * a batch more. Accepted: two of them that cancel out in one program, each showing alone, pass there.
 *
 * - its types' identities numbered last first (`numberBackwards`), which types are keyed by;
 * - lowered over a std lowering of its own, taking over none of the entries the subjects before it
 *   kept (src/compiler/lowering/tables/std/std-lowering.ts);
 * - its pending entries lowered last first.
 *
 * It reports no error either (../swept.ts `reloweredOf`), and encodes to the bytes the program's compile does, so the check reads no layout. A program's
 * identity (src/definition/run/program-identity.ts) would show less: it reads no entry's code. Where
 * they differ, the failure says which of the three alone shows, and names its file (../swept.ts
 * `heldNamingItsFile`).
 */

import { expect } from 'vitest';
import { numberBackwards } from '../../../src/compiler/compile.test-kit.ts';
import { type LoweringOptions, lowerStarts } from '../../../src/compiler/lowering/lower.ts';
import { StdLowering } from '../../../src/compiler/lowering/tables/std/std-lowering.ts';
import { optimize } from '../../../src/compiler/optimizer/index.ts';
import { definitionBytes } from '../../../src/definition/definition.ts';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { memo } from '../../../src/foundation/structures/memo/index.ts';
import type { Prepare } from '../../golden/pipeline/index.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import {
  type Check,
  encodedOf,
  heldNamingItsFile,
  type Relowering,
  reloweredOf,
} from '../swept.ts';

/** A way of compiling a program again: what is done first to it, and how it is lowered. */
interface Twin {
  readonly prepare?: Prepare;
  /** The program lowered, not optimized yet. */
  readonly lowering: Relowering;
}

/** A program lowered as `options` says. */
function lowered(options: () => LoweringOptions): Relowering {
  return (checker, main) => lowerStarts(checker, main, options()).definition;
}

const lastFirst = { order: (count: number) => count - 1 };

const turnedRound: Twin = {
  prepare: numberBackwards,
  lowering: lowered(() => ({ std: new StdLowering(), ...lastFirst })),
};

/** Each thing `turnedRound` turns, alone, by what a Definition differing by it shows. */
const alone: Readonly<Record<string, Twin>> = {
  'how types were numbered': { prepare: numberBackwards, lowering: lowered(() => ({})) },
  'what the std kept': { lowering: lowered(() => ({ std: new StdLowering() })) },
  'the order entries were lowered in': { lowering: lowered(() => lastFirst) },
};

function bytesOf(subject: ProgramSubject, { lowering, prepare }: Twin): Uint8Array {
  return definitionBytes(optimize(reloweredOf(subject, lowering, prepare)));
}

/**
 * `subject`'s twin turned round, before it is optimized: a build of the same program, folded alike,
 * whose registers, labels and tables are its own (other-build.ts), lowered once for both checks.
 */
export function unoptimizedTwinOf(subject: ProgramSubject): Definition {
  return reloweredOf(subject, turnedRound.lowering, turnedRound.prepare);
}

const turnedBytes = new WeakMap<Definition, Uint8Array>();

function alike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  return heldNamingItsFile(subject, (each) => {
    const { bytes } = encodedOf(each);
    const turned = memo(turnedBytes, unoptimizedTwinOf(each), () => bytesOf(each, turnedRound));
    if (Buffer.compare(turned, bytes) !== 0) {
      const shown = Object.entries(alone).filter(
        ([, twin]) => Buffer.compare(bytesOf(each, twin), bytes) !== 0,
      );
      expect.fail(
        `The Definition shows ${shown.map(([what]) => what).join(' and ') || 'these only together'}.`,
      );
    }
    return 1;
  });
}

export const compileOrder: Check = { holds: { stating: alike, example: alike } };
