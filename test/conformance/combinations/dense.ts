/**
 * Dense programs (docs/work/language-coverage/design.md §4): one body making values of many kinds,
 * holding them in more places as it goes, writing them in place, waiting, committing, cancelling
 * calls keeping them and letting keepers go between, then reading every value from every place it
 * is held. A grid's cell holds one value; here holders of different values and writes interleave,
 * as they do where ownership bugs escaped (research/bug-history.md, P1 and P5). Kinds, holders and
 * events are holding.ts's, as the holders grid's are.
 *
 * - A program is drawn as steps over indexes, each taken modulo what exists when it runs, so every
 *   draw is a program and fast-check shrinks one to its fewest steps.
 * - A model renders each step: every place keeps the text it reads as, and a write changes only
 *   the variable it writes, never a holder made of it before (§7.2), so a program must give each
 *   place's text in the order its places were made, an expectation needing no oracle but the spec.
 * - Every second holder of a variable holds its `clone` (§7.2, proposal 25B rule 2), so a write
 *   copying a value another holder shares pays a copy the source asked for, which a run checking
 *   copies' causes demands; a closure captures a constant clone, never the variable a write changes.
 *   Every rendered program then checks clean, the property's premise.
 */

import fc from 'fast-check';
import { events, holderHelpers, holders, type Kind, kinds } from './holding.ts';

/** A drawn step: what it does, and the indexes it picks its operands by. */
interface Step {
  readonly op: (typeof operations)[number];
  readonly first: number;
  readonly second: number;
}

const holderNames = Object.keys(holders) as (keyof typeof holders)[];

const operations = [
  'make',
  'makeVariable',
  'reassign',
  'write',
  ...holderNames,
  'await',
  'commit',
  'cancel',
  'dispose',
] as const;

const kindNames = Object.keys(kinds) as (keyof typeof kinds)[];

/** A dense program: its text, and what its run gives. */
export interface DenseProgram {
  readonly text: string;
  readonly outcome: string;
}

/** Programs of up to `maxSteps` steps, at least one value made first. */
export function densePrograms(maxSteps = 24): fc.Arbitrary<DenseProgram> {
  const step = fc.record({
    op: fc.constantFrom(...operations),
    first: fc.nat(),
    second: fc.nat(),
  });
  return fc
    .tuple(fc.nat(), fc.array(step, { maxLength: maxSteps }))
    .map(([kind, steps]) => programOf([{ op: 'make', first: kind, second: 0 }, ...steps]));
}

/** A place a value is read at: where, its kind, what it reads as, and whether it is a variable. */
interface Place {
  readonly at: string;
  readonly kind: Kind;
  shows: string;
  readonly variable: boolean;
}

/** The program `steps` make, each rendered through the model. */
function programOf(steps: readonly Step[]): DenseProgram {
  const places: Place[] = [];
  const lines: string[] = [];
  const used = new Set<Kind>();
  const fresh = (prefix: string) => `${prefix}${lines.length}`;
  /** A place's value as a second holder takes it: a variable's clone, a constant's own. */
  const source = ({ at, variable }: Place) => (variable ? `clone(${at})` : at);
  for (const { op, first, second } of steps) {
    const place = places[first % Math.max(places.length, 1)] as Place;
    const variables = places.filter((each) => each.variable);
    const target = variables[second % Math.max(variables.length, 1)];
    switch (op) {
      case 'make':
      case 'makeVariable': {
        const kind: Kind = kinds[kindNames[first % kindNames.length] as keyof typeof kinds];
        const name = fresh('v');
        used.add(kind);
        lines.push(`${op === 'make' ? 'const' : 'let'} ${name} = ${kind.make}`);
        places.push({ at: name, kind, shows: kind.shows, variable: op === 'makeVariable' });
        break;
      }
      case 'reassign':
        if (target !== undefined) {
          lines.push(`${target.at} = ${target.kind.make}`);
          target.shows = target.kind.shows;
        }
        break;
      case 'write': {
        const write = target?.kind.write;
        if (target !== undefined && write !== undefined) {
          lines.push(write.line(target.at));
          target.shows = write.shows;
        }
        break;
      }
      case 'capture': {
        const kept = fresh('k');
        lines.push(`const ${kept} = ${source(place)}`);
        const name = fresh('h');
        const { make, at } = holders.capture(kept, name);
        lines.push(`const ${name} = ${make}`);
        places.push({ at, kind: place.kind, shows: place.shows, variable: false });
        break;
      }
      case 'field':
      case 'element':
      case 'mapValue': {
        const name = fresh('h');
        const { make, at } = holders[op](source(place), name);
        lines.push(`const ${name} = ${make}`);
        places.push({ at, kind: place.kind, shows: place.shows, variable: false });
        break;
      }
      case 'await':
      case 'commit':
        lines.push(...events[op](place.at, 'ista'));
        break;
      case 'cancel':
        lines.push(...events.cancel(source(place), 'ista', fresh('pending')));
        break;
      case 'dispose':
        lines.push(...events.dispose(place.at));
        break;
      default:
        break;
    }
  }
  const reads = places.map(({ at, kind }) => `(${kind.read(at)})`);
  return {
    text: [
      "import * as runtime from '/std/runtime'",
      ...holderHelpers,
      ...[...used].flatMap(({ declarations = [] }) => declarations),
      'live async fn main() -> String: await runtime.run(runtime.id()) _main()',
      'ista async fn _main() -> String:',
      ...lines.map((line) => `  ${line}`),
      `  [${reads.join(', ')}].join("|")`,
      '',
    ].join('\n'),
    outcome: JSON.stringify(places.map(({ shows }) => shows).join('|')),
  };
}
