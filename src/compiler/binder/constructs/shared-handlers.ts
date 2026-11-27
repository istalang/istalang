/** The handlers several construct tables share: for nodes that hold no names, and for a node the parser rejected. */

import type { Invalid } from '../../syntax/tree/node.ts';
import type { LocalBinder } from '../module/local-binder.ts';
import type { Scope } from '../module/scope.ts';

/** The handler of a kind whose nodes hold no names. */
export const holdsNoNames = (): void => undefined;

/**
 * The handler of an Invalid node standing where one node goes: it holds only the annotations the
 * parser rejected there, bound where it stands (§5.5).
 */
export const bindRejected = (binder: LocalBinder, node: Invalid, scope: Scope): void => {
  binder.annotations(node, scope);
};
