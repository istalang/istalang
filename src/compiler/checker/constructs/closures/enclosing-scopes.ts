/**
 * Loop labels belong to their function (§11.1). A nested function has its own loop stack.
 */

import { withPushed } from '../../../../foundation/structures/collections/stack.ts';
import type { Loop } from '../../../syntax/statements/loops.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { Enclosing } from '../../contexts/body/function-frames.ts';

/** Enclosing loops, innermost last. */
export class EnclosingScopes implements Enclosing {
  readonly #scopes: Loop[] = [];
  inside<Result>(scope: Loop, check: () => Result): Result {
    return withPushed(this.#scopes, scope, check);
  }

  get innermostLoop(): Loop | undefined {
    return this.#scopes.at(-1);
  }

  labelled(name: Identifier): Loop | undefined {
    return this.#scopes.findLast((scope) => scope.label?.text === name.text);
  }
}
