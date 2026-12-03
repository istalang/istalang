/** A program closing a cycle at run time: the statements of a soup's `_main`, and what it declares. */
export interface CyclicCase {
  readonly name: string;
  readonly body: readonly string[];
  readonly extra?: readonly string[];
}
