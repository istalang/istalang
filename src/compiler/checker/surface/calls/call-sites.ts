/** Where a call stands: the node it resolved at, whether a node calls, what names its function, and the role of a call the language makes. */

import type { MemberAccess } from '../../../syntax/expressions/access/index.ts';
import type { Call, TypeApplication } from '../../../syntax/expressions/calls/index.ts';
import type { Identifier, NodeOf } from '../../../syntax/tree/node.ts';

/**
 * Nodes the checker resolves to the function they call: a call, its trailing lambda among its
 * arguments (§6.5), an operator that calls a function (§10.2), indexing, which calls `op_index`, an
 * assignment, whose compound operator calls a function, and a member access reading a getter,
 * `x.g`, the call `g(x)` (§5.2). A function named as a value calls nothing where it stands
 * (`FunctionNaming`); a call of a function value resolves to none (`CheckedBody.valueCalls`), and a
 * call the language makes is implicit (`ImplicitRole`).
 */
export type ResolvedSite = NodeOf<
  'Call' | 'Binary' | 'Unary' | 'Assignment' | 'Index' | 'MemberAccess'
>;

/** Whether `site` calls what it resolves to, as a call does. */
export function isCalling(site: NodeOf<string>): site is Call {
  return site.kind === 'Call';
}

/**
 * What names functions as a value (§6.4), where the function it names is recorded: a name, `f`,
 * plain or qualified, `ns.f` or `T.f`, maybe given type arguments, `f<Int>`.
 */
export type FunctionNaming = Identifier | MemberAccess | TypeApplication;

/**
 * What a call the language makes for a construct, with no call written, does there
 * (resolution/applying/implicit.ts).
 */
export type ImplicitRole =
  /** `iterate`, which an iteration through a cursor calls on what it runs over (§8.4). */
  | 'iterate'
  /**
   * `onAwait`, which an `await` or a `select`'s case calls on what it waits on, with the wait's
   * resolver (proposal 8, Rule 5).
   */
  | 'onAwait'
  /**
   * The `op_compare` an ordering calls, which no operator's function stands for: a comparison's, a
   * range pattern's bound's, or an array pattern's length against its fixed count.
   */
  | 'compare'
  /** The `includes` an `in` or `not in` calls, at its right operand (§10.2). */
  | 'includes'
  /** The `op_not` a `!=` or `not in` calls on what it recorded, at the comparison (§10.2). */
  | 'not'
  /** An array pattern's reads of its array (§11.3): its length, an item, and the items between. */
  | 'length'
  | 'item'
  | 'rest'
  /** Writing an element of a place back, changed or whole, with `op_setIndex` (§10.2). */
  | 'write'
  /** The `default()` a map literal of a type other than `Map` starts from (§3.3). */
  | 'default'
  /** Assigning an entry of such a map literal with `op_setIndex`. */
  | 'insert';
