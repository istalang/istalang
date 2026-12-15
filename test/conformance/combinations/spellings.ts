/**
 * Equivalence sets generated from one body and its spellings (docs/work/language-coverage/design.md
 * §4: combinations are generated, never enumerated by hand), so the copies a set compares can't
 * drift apart: a body copied by hand under two signatures stops testing their equivalence the day
 * one copy changes and still gives the outcome.
 *
 * - A spelling is a function's head written one way: its binders and the types its head and body
 *   name, by the names the head and body read them by. Each spelling's function is the same body.
 * - An instantiation set (§8.1) spells one generic function twice, as declared and at its type
 *   arguments written out, and calls it inferred, with the arguments given, and as the instance.
 * - A function is named for its set and spelling, so two sets' functions never meet in a combined
 *   module (generated.ts), whichever runs it happens to hold.
 */

import type { RunEquivalence } from './equivalences.ts';
import { capitalized } from './generated.ts';

/** What a head and a body read: each type they name, by the name they read it by. */
export type Types = Readonly<Record<string, string>>;

/** A function head spelled one way. */
export interface Spelling {
  /** Type parameters with their conditions, as `<T: Addable>`; none for a plain function. */
  readonly binders?: string;
  readonly types: Types;
}

/** One body under each spelling, and the expression each member calls its function in. */
export interface SpelledSet {
  readonly name: string;
  /** The type of each member's value. */
  readonly type: string;
  readonly outcome: string;
  readonly declarations?: readonly string[];
  readonly spellings: Readonly<Record<string, Spelling>>;
  /** The head after the name and binders, as `(x: T) -> T`. */
  readonly head: (types: Types) => string;
  /** The body's lines, unindented, given the name of the function it is the body of. */
  readonly body: (types: Types, self: string) => readonly string[];
  /** The member's expression, given the function it calls. */
  readonly use: (callee: string) => string;
}

/** A generic function beside its instance at `typeArguments`. */
export interface InstantiationSet extends Omit<SpelledSet, 'spellings'> {
  readonly binders: string;
  /** Each type parameter, by name, with its argument, in the order the parameters are declared. */
  readonly typeArguments: readonly (readonly [string, string])[];
  /** Why no member infers the arguments, where none can (§8.1 leaves them open). */
  readonly notInferred?: string;
}

/** The function of `set`'s spelling `spelling`. */
function functionOf(set: string, spelling: string): string {
  return `${set}${capitalized(spelling)}`;
}

/** `set` as a run equivalence: one function per spelling, a member calling each. */
export function spelledSet(set: SpelledSet): RunEquivalence {
  const { name, type, outcome, declarations = [], spellings, head, body, use } = set;
  return {
    name,
    type,
    outcome,
    declarations: [
      ...declarations,
      ...Object.entries(spellings).flatMap(([spelling, { binders = '', types }]) => [
        `fn ${functionOf(name, spelling)}${binders}${head(types)}:`,
        ...body(types, functionOf(name, spelling)).map((line) => `  ${line}`),
      ]),
    ],
    members: Object.fromEntries(
      Object.keys(spellings).map((spelling) => [spelling, use(functionOf(name, spelling))]),
    ),
  };
}

/** `set` as a run equivalence: the generic called inferred and given, beside its instance. */
export function instantiationSet(set: InstantiationSet): RunEquivalence {
  const { name, binders, typeArguments, notInferred, use } = set;
  const parameters = Object.fromEntries(typeArguments.map(([parameter]) => [parameter, parameter]));
  const spelled = spelledSet({
    ...set,
    spellings: {
      generic: { binders, types: parameters },
      instance: { types: Object.fromEntries(typeArguments) },
    },
  });
  const generic = functionOf(name, 'generic');
  return {
    ...spelled,
    members: {
      ...(notInferred === undefined ? { inferred: use(generic) } : {}),
      given: use(`${generic}<${typeArguments.map(([, argument]) => argument).join(', ')}>`),
      instance: use(functionOf(name, 'instance')),
    },
  };
}
