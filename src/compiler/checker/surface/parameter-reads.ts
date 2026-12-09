/**
 * What a generic function's code reads of its type parameters (§8.1), each read where it reads it,
 * and whether each is opaque: the checker's parametricity answer (rules/parametricity/), which
 * lowering shares instances by. An opaque parameter is read nowhere, by the code or by a callee it
 * is given to: one instance per representation of its argument runs every instantiation alike
 * (lowering/tables/instances/stencils.ts).
 *
 * - **A read is the cause, with its site and what it reads by,** so one query explains an unshared
 *   instance, and a reader deciding a read differently (a type passed at run time) dispatches on
 *   its kind instead of re-deriving it.
 * - **A type read by its layout** (`layout`) is the part of the type naming the parameter that
 *   tells types apart: a union, a computed, recursive or `any` type, a meet, a difference, a function
 *   type's pack or mark, an `Instance`, or a declared type at an argument its own parameter
 *   constrains; the reader dispatches on its `kind`.
 * - **A call giving it to a callee is an edge** (`callee`), listed whether or not the callee reads
 *   it, so a reader closes over callees itself; only the verdict (`opaque`) asks them, the first
 *   in the order calls are reached, since every callee asked is an edge of the memo's call graph,
 *   whose cycles (`cycle`) answer conservatively, every parameter read.
 * - **By class:** witnesses are `bound` and `requirement`; a field loop's type is a `shape`; a
 *   codec is a `native` (an extern per type) or a callee's read.
 */

import type { TypeBinder } from '../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { NodeOf } from '../../syntax/tree/node.ts';
import type { TraitBound, Type } from '../types/type/index.ts';
import type { ResolvedCall } from './calls/resolved-call.ts';

/**
 * One read of a type parameter, at the node reading it:
 *
 * - `layout`: a value's or signature's type, `type` the part naming the parameter that its layout
 *   reads by (the banner).
 * - `member`: which member of the union `type` a value is: a match, a member step, a presence test.
 * - `test`: whether a value is of `type`, a downcast.
 * - `field`: a field read by name through `type`: a trait's required field, a rest of fields, a
 *   struct type the parameter is held within.
 * - `bound`: a witness of `bound`, a trait bound of its condition or of another parameter's naming
 *   it; `requirement`: a requirement call `call` instantiated through it.
 * - `shape`: a shape condition, whose fields an instantiation reads.
 * - `oneMember`: it stands for one member of a union (`K in U`); `typeValue`: the one value its
 *   type holds, named as a value.
 * - `pack`: it is a pack.
 * - `conversion`: a conversion of parts, or `==` between a side naming it and one that doesn't,
 *   each derived from the types an instantiation makes.
 * - `perInstance`: state per instance: a `transient` variable, or a mock replacing its entry.
 * - `native`: an extern not `@_Parametric`, whose native may read its type arguments.
 * - `callee`: given to `callee`'s type argument at `position`, read as the callee reads it, and
 *   read outright where the callee declares no type parameter there.
 * - `cycle`: the function's answer is asked within its own computation, another way than calling
 *   itself with its own parameters.
 */
export type ParameterRead =
  | {
      readonly kind: 'layout' | 'member' | 'test' | 'field';
      readonly at: NodeOf<string>;
      readonly type: Type;
    }
  | { readonly kind: 'bound'; readonly at: NodeOf<string>; readonly bound: TraitBound }
  | { readonly kind: 'requirement'; readonly at: NodeOf<string>; readonly call: ResolvedCall }
  | {
      readonly kind:
        | 'shape'
        | 'oneMember'
        | 'typeValue'
        | 'pack'
        | 'conversion'
        | 'perInstance'
        | 'native'
        | 'cycle';
      readonly at: NodeOf<string>;
    }
  | {
      readonly kind: 'callee';
      readonly at: NodeOf<string>;
      readonly callee: FunctionDeclaration;
      readonly position: number;
    };

/** What a function's code reads of one type parameter, and whether it is read nowhere. */
export interface ParameterReading {
  readonly reads: readonly ParameterRead[];
  /** No read but calls giving it to callees reading it nowhere, or to the function itself. */
  readonly opaque: boolean;
}

/** What a function's code reads of each of its type parameters, every one a key. */
export type ParameterReads = ReadonlyMap<TypeBinder, ParameterReading>;

/** Whether `parameter`, one of the function's own, is read nowhere. */
export function isOpaque(reads: ParameterReads, parameter: TypeBinder): boolean {
  return reads.get(parameter)?.opaque === true;
}
