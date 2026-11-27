/**
 * What a name of a body denotes, as checking decided it: the entity checking chose for a name
 * binding left open, else the one binding gave it. Binding leaves two kinds of name to checking:
 * a bare variant, chosen by the type expected of it (§5.3), and `it` in a block lambda, the block's
 * parameter where the function type it is expected as takes exactly one (§6.5). Every reader of a
 * body's names reads them here, so none tells a chosen name from a bound one.
 */

import type { Entity } from '../../../binder/entities/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { Checker } from '../../check.ts';

/** The checker, module and body a name is read in; no body for one read outside any. */
export interface NameScope {
  readonly checker: Pick<Checker, 'bindings'>;
  readonly module: ModuleId;
  readonly body?: { readonly chosenEntityOf: (name: Identifier) => Entity | undefined } | undefined;
}

/** What `name` denotes in its body: the entity checking chose for it, else binding's. */
export function entityInBody(
  { checker, module, body }: NameScope,
  name: Identifier,
): Entity | undefined {
  return body?.chosenEntityOf(name) ?? checker.bindings.entityOf(module, name);
}
