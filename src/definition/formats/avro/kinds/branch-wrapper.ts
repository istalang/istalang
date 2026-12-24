/**
 * How avsc's wrapped union takes a value: in an object whose one key names its branch. Each branch
 * has a class of its own, whose objects share one layout: written as a literal with the key
 * computed, a wrapper per union value took a third of encoding a Definition.
 */

/** Wraps a value in the branch it is made for. */
export type BranchWrapper = (value: unknown) => object;

/** Wraps values in the branch avsc names `name`. */
export function wrapperOf(name: string): BranchWrapper {
  class Wrapped {
    readonly [branch: string]: unknown;
    constructor(value: unknown) {
      (this as Record<string, unknown>)[name] = value;
    }
  }
  return (value) => new Wrapped(value);
}
