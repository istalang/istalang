/**
 * The body of each function a parse made, held apart from the function as the tree holds it
 * (syntax/tree/index.ts): a parse undone or a node made Invalid lets a function go, so the record
 * keeps every body parsed and the tree takes those its functions still hold (parse.ts).
 */

import { type FunctionDeclaration, nestedFunctionSpan } from '../syntax/declarations/functions.ts';
import type { Block } from '../syntax/statements/index.ts';
import type { SyntaxNode } from '../syntax/tree/index.ts';
import type { AnchoredSpan } from '../syntax/tree/positions.ts';

export class FunctionBodies {
  readonly #bodies = new Map<FunctionDeclaration, Block>();

  /** Every body recorded, functions the parser let go of since included. */
  get recorded(): ReadonlyMap<FunctionDeclaration, Block> {
    return this.#bodies;
  }

  /** Records `body` as `declaration`'s. */
  add(declaration: FunctionDeclaration, body: Block): void {
    this.#bodies.set(declaration, body);
  }

  /** Gives `from`'s body, if it has one, to `to`, the same function made anew. */
  move(from: FunctionDeclaration, to: FunctionDeclaration): void {
    const body = this.#bodies.get(from);
    if (body !== undefined) {
      this.#bodies.delete(from);
      this.#bodies.set(to, body);
    }
  }

  /**
   * The span `node` covers with the body recorded for it: a local function's, header and body, in
   * one segment; any other node's own.
   */
  wholeSpanOf(node: SyntaxNode): AnchoredSpan {
    return node.kind === 'FunctionDeclaration'
      ? nestedFunctionSpan(node, this.#bodies.get(node))
      : node.span;
  }
}
