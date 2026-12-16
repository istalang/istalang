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
 * - A value also passes through a context of templates/holders.ts into a new constant, its body a
 *   block expression (§10.1), so a construct a value passes through is spelled once for cases and
 *   dense programs alike. A context fits a place of `_main` where its body alone reads the value,
 *   it runs in ista code, fresh, and doesn't leave `_main`. It takes a clone, constants' too, since a
 *   context may keep its value behind a handle across a wait, where only a clone causes the copy
 *   (§7.2). It reads as its source did, so the model holds it as it holds a second holder.
 * - Every second holder of a variable holds its `clone` (§7.2, proposal 25B rule 2), so a write
 *   copying a value another holder shares pays a copy the source asked for, which a run checking
 *   copies' causes demands; a closure captures a constant clone, never the variable a write changes.
 *   Every rendered program then checks clean, the property's premise.
 */

import fc from 'fast-check';
import { programRunning } from '../../main-runs.test-kit.ts';
import { indented } from './generated.ts';
import { events, holderHelpers, holders, type Kind, kinds } from './holding.ts';
import { contexts } from './templates/holders.ts';
import type { Case, Context } from './templates.ts';

/** A drawn step: what it does, and the indexes it picks its operands by. */
interface Step {
  readonly op: (typeof operations)[number];
  readonly first: number;
  readonly second: number;
}

const holderNames = Object.keys(holders) as (keyof typeof holders)[];

/** A value only a context's body may read, to find where a context puts it. */
const probed = 'probedValue';

/** Whether `context` can pass a value at a place of `_main` (see the banner). */
function fitsPlace(context: Context): boolean {
  if (context.mark !== undefined || context.persisted || context.leaves || context.modules) {
    return false;
  }
  const {
    body,
    declarations = [],
    modules,
  } = context.holding({
    name: 'probe',
    type: 'Int',
    value: probed,
    outcome: '',
  });
  return (
    modules === undefined &&
    !declarations.join('\n').includes(probed) &&
    body.join('\n').includes(probed)
  );
}

const throughs = contexts.filter(fitsPlace);

const operations = [
  'make',
  'makeVariable',
  'reassign',
  'write',
  ...holderNames,
  'through',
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

/**
 * The body passing the value at `place` through `context` as the case named `name`, and what
 * `context` declares for it, or nothing where the case doesn't fit it.
 */
function passedThrough(context: Context, place: Place, name: string) {
  // A kind is `Typed` (templates.ts): the case is its type at the place, the program declaring
  // what the kind needs once for every place.
  const { type, optional } = place.kind;
  const passed: Case = {
    type,
    ...(optional && { optional }),
    name,
    value: `clone(${place.at})`,
    outcome: JSON.stringify(place.shows),
  };
  if (context.fits?.(passed) === false) {
    return;
  }
  const { body, declarations = [] } = context.holding(passed);
  return { body, declarations: [...(context.declarations ?? []), ...declarations] };
}

/** The line changing `target`, a variable, by `op`, and what it reads as then, where there is one. */
function changeOf(op: 'reassign' | 'write', target: Place | undefined) {
  const write = op === 'reassign' ? reassigning(target?.kind) : target?.kind.write;
  return target === undefined || write === undefined
    ? undefined
    : { target, line: write.line(target.at), shows: write.shows };
}

/** A reassignment of a variable of `kind` to a value made again, as a write it makes. */
function reassigning(kind: Kind | undefined) {
  return kind && { line: (at: string) => `${at} = ${kind.make}`, shows: kind.shows };
}

/** A place's value as a second holder takes it: a variable's clone, a constant's own. */
function sourceOf({ at, variable }: Place): string {
  return variable ? `clone(${at})` : at;
}

/** The program `steps` make, each rendered through the model. */
function programOf(steps: readonly Step[]): DenseProgram {
  const places: Place[] = [];
  const lines: string[] = [];
  const declarations: string[] = [];
  const fresh = (prefix: string) => `${prefix}${lines.length}`;
  for (const { op, first, second } of steps) {
    const place = places[first % Math.max(places.length, 1)] as Place;
    const variables = places.filter((each) => each.variable);
    const target = variables[second % Math.max(variables.length, 1)];
    switch (op) {
      case 'make':
      case 'makeVariable': {
        const kind: Kind = kinds[kindNames[first % kindNames.length] as keyof typeof kinds];
        const name = fresh('v');
        declarations.push(...(kind.declarations ?? []));
        lines.push(`${op === 'make' ? 'const' : 'let'} ${name} = ${kind.make}`);
        places.push({ at: name, kind, shows: kind.shows, variable: op === 'makeVariable' });
        break;
      }
      case 'reassign':
      case 'write': {
        const change = changeOf(op, target);
        if (change !== undefined) {
          lines.push(change.line);
          change.target.shows = change.shows;
        }
        break;
      }
      case 'local':
      case 'reassigned':
      case 'field':
      case 'element':
      case 'mapValue':
      case 'captured':
      case 'destructured': {
        const { lines: holding, at } = holders[op](sourceOf(place), fresh('h'));
        lines.push(...holding);
        places.push({ at, kind: place.kind, shows: place.shows, variable: false });
        break;
      }
      case 'through': {
        const name = fresh('t');
        const passed = passedThrough(throughs[second % throughs.length] as Context, place, name);
        if (passed !== undefined) {
          lines.push(`const ${name} = {`, ...indented(passed.body), '}');
          declarations.push(...passed.declarations);
          places.push({ at: name, kind: place.kind, shows: place.shows, variable: false });
        }
        break;
      }
      case 'await':
      case 'commit':
      case 'cancel':
      case 'dispose':
        lines.push(...events[op].lines(sourceOf(place), 'ista', fresh('pending')));
        break;
      default:
        break;
    }
  }
  const reads = places.map(({ at, kind }) => `(${kind.read(at)})`);
  return {
    text: programRunning(
      'String',
      [...lines, `[${reads.join(', ')}].join("|")`].join('\n'),
      ...new Set([...holderHelpers, ...declarations]),
    ),
    outcome: JSON.stringify(places.map(({ shows }) => shows).join('|')),
  };
}
