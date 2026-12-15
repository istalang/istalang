/**
 * Dense programs (docs/work/language-coverage/design.md §4): one body making values of many kinds
 * (kinds.ts), holding them in more places as it goes, waiting, committing, cancelling and letting
 * keepers go between, then reading every value from every place it is held. A grid's cell holds one
 * value; here holders of different values interleave, as they do where ownership bugs escaped
 * (research/bug-history.md, P1 and P5).
 *
 * - A program is drawn as steps over indexes, each taken modulo what exists when it runs, so every
 *   draw is a program and fast-check shrinks one to its fewest steps.
 * - Value semantics (§7.2) says no step changes a value, so a program must give every kind's
 *   `shows`, in the order its places were made: the expectation needs no oracle but the spec.
 */

import fc from 'fast-check';
import { holderHelpers, type Kind, kinds } from './kinds.ts';

/** A drawn step: what it does, and the indexes it picks its operands by. */
interface Step {
  readonly op: (typeof operations)[number];
  readonly first: number;
  readonly second: number;
}

const operations = [
  'make',
  'makeVariable',
  'reassign',
  'field',
  'element',
  'mapValue',
  'capture',
  'await',
  'commit',
  'cancel',
  'release',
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

/** A value's place: where it can be read, its kind, and whether it may be reassigned. */
interface Place {
  readonly at: string;
  readonly kind: Kind;
  readonly variable?: boolean;
}

/** The program `steps` make. */
function programOf(steps: readonly Step[]): DenseProgram {
  const places: Place[] = [];
  const lines: string[] = [];
  const used = new Set<Kind>();
  const pick = (index: number) => places[index % places.length] as Place;
  const fresh = (prefix: string) => `${prefix}${lines.length}`;
  for (const { op, first, second } of steps) {
    const place = pick(first);
    switch (op) {
      case 'make':
      case 'makeVariable': {
        const kind: Kind = kinds[kindNames[first % kindNames.length] as keyof typeof kinds];
        const name = fresh('v');
        used.add(kind);
        lines.push(`${op === 'make' ? 'const' : 'let'} ${name} = ${kind.make}`);
        places.push({ at: name, kind, variable: op === 'makeVariable' });
        break;
      }
      case 'reassign': {
        const variables = places.filter(({ variable }) => variable === true);
        const target = variables[second % Math.max(variables.length, 1)];
        if (target !== undefined) {
          lines.push(`${target.at} = ${target.kind.make}`);
        }
        break;
      }
      case 'field':
      case 'element':
      case 'mapValue':
      case 'capture': {
        const name = fresh('h');
        const held = {
          field: [`Holding{item: ${place.at}}`, `${name}.item`],
          element: [`[${place.at}]`, `${name}[0]`],
          mapValue: [`["k": ${place.at}]`, `${name}["k"]`],
          capture: [`fn(): ${place.at}`, `${name}()`],
        }[op];
        lines.push(`const ${name} = ${held[0]}`);
        places.push({ at: held[1] as string, kind: place.kind });
        break;
      }
      case 'await':
        lines.push('await pauseIsta()');
        break;
      case 'commit':
        lines.push('await runtime.commit()');
        break;
      case 'cancel': {
        const name = fresh('pending');
        lines.push(`const ${name} = keptIsta(${place.at})`, `drop ${name}`);
        break;
      }
      case 'release':
        lines.push(`released(${place.at})`);
        break;
      default:
        break;
    }
  }
  const reads = places.map(({ at, kind }) => kind.read(at));
  return {
    text: [
      "import * as runtime from '/std/runtime'",
      ...holderHelpers,
      ...[...used].flatMap(({ declarations = [] }) => declarations),
      'live async fn main() -> String: await runtime.run(runtime.id()) _main()',
      'ista async fn _main() -> String:',
      ...lines.map((line) => `  ${line}`),
      `  [${reads.map((read) => `(${read})`).join(', ')}].join("|")`,
      '',
    ].join('\n'),
    outcome: JSON.stringify(places.map(({ kind }) => kind.shows).join('|')),
  };
}
