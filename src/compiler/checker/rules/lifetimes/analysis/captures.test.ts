/**
 * A closure called where it was made does to a constant it captured by value what a direct call
 * given that constant does: the capture's parts bind as the constant's own. Bound as parts of the
 * closure's slot, a second set of nodes that alias the constant whole, an effect on one part
 * lands on every part, and the function reads as keeping its plain parameter (a false 5180, as
 * FormBuilder's `Form.validate` showed through `tracked`).
 */

import { describe, expect, it } from 'vitest';
import { copiesOf } from '../copies.test-kit.ts';

/** A callee relating two parts of its plain parameter, called directly and through a closure. */
const main = `shared struct Node { next: Node? = none }
struct Model { node: Node, names: Array<String> }
struct Extra { node: Node, tags: Array<String> }
struct Form { model: Model, extra: Extra }

fn join(self: Form): self.model.node->next = self.extra.node

fn direct(self: Form): self.join()

fn throughClosure(self: Form):
  const run = fn(): self.join()
  run()

fn each(body: fn() -> Unit): body()

fn throughCallback(self: Form): each(fn(): self.join())
`;

/** What `name`'s summary says holds what. */
function keepsOf(name: string): readonly string[] {
  return copiesOf(main, name).filter((line) => line.startsWith('keeps'));
}

describe('a closure over a constant captured by value', () => {
  it.each(['throughClosure', 'throughCallback'])(
    'relates the parts of the constant as a direct call does, in %s',
    (name) => {
      const direct = keepsOf('direct');
      expect(direct).toContain('keeps self.extra.node in self.model.node');
      expect(keepsOf(name)).toEqual(direct);
    },
  );
});
