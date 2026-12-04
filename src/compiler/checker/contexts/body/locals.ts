/**
 * A body's locals whose uses still decide their types (proposal 21, Rule 3), as the constructs
 * checked in the body see them: what declares one, what its uses read, write and choose by. The
 * locals themselves are wiring/body/ (open-locals.ts, body-locals.ts); a body's constraint scopes,
 * which start from them, are scopes.ts.
 *
 * This is the body's contract, so it names inference, whose system of variables the locals hold;
 * only what checks a body imports it, never the type model (.dependency-cruiser.mjs).
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { Inference } from '../../types/inference/infer.ts';
import type { OpenKey, Type } from '../../types/type/index.ts';

/** A body's locals whose uses still decide their types, as its checking reads and writes them. */
export interface Locals {
  /**
   * Checks `initializer`, a local's declared with no annotation, by `check`, leaving open what
   * nothing decides of its type, for the local's uses to settle (proposal 21, Rule 3): its type.
   */
  readonly declaringLocal: <Result>(initializer: Expression, check: () => Result) => Result;
  /**
   * Holds `inference`'s variables open for the uses of the local `node`, an empty literal, is the
   * initializer of, a choice made before they decide one reading it as `readByChoices` if given;
   * false where it is none, and `inference` stays the literal's own.
   */
  readonly openLocal: (
    node: Expression,
    inference: Inference,
    variables: readonly OpenKey[],
    readByChoices?: Type,
  ) => boolean;
  /**
   * `type`, read by a choice made now (proposal 21, Rule 2: a member of a value of it, the overload
   * an argument of it chooses), with what a local's uses still decide in it settled first by the
   * uses so far; one nothing decides yet is reported at its literal, read as the error type.
   */
  readonly settledNow: (type: Type, site: NodeOf<string>) => Type;
  /**
   * `type`, a value's read to choose by it now (a member, a pattern, `??`): settled first where it
   * is itself what a local's uses still decide (`settledNow`), as `xs[0]` of an open `xs` is; a type
   * holding one further in, as `xs` itself, stays open for its uses.
   */
  readonly choosing: (type: Type, site: NodeOf<string>) => Type;
  /**
   * A value of `found` written into `place` by `site`: what a local's uses still decide in either
   * bounded by it, a value flowing in (Rule 3), so a later write may still widen it.
   */
  readonly writtenInto: (found: Type, place: Type, site: NodeOf<string>) => void;
  /** Whether `type` holds a variable a local's uses still decide (`declaringLocal`). */
  readonly holdsOpen: (type: Type) => boolean;
  /**
   * `type` where a use takes it exactly as `as`, a choice made now (Rule 2): what a local's uses
   * still decide in either equated, `type` as it is then fixed; `type` itself where neither holds
   * any.
   */
  readonly exactly: (type: Type, as: Type) => Type;
  /** Notes that `type` flows out of its function, as an inferred result does (Rule 3). */
  readonly escapes: (type: Type) => void;
  /**
   * Runs `work` with `types` as what the locals' uses decide settles them: at once, as they stand,
   * where none holds one, giving what it gives; else once they have, giving undefined (Rule 3).
   */
  readonly settledFor: <Result>(
    types: readonly Type[],
    work: (solved: (type: Type) => Type) => Result,
  ) => Result | undefined;
}
