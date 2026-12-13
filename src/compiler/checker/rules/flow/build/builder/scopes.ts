/**
 * A scope releases the locals it owns on normal or early exit (§7.1, §16). A statement owns
 * its temporaries and a loop its header; an early exit releases unclaimed temporaries and
 * the locals in each scope it leaves, innermost first. A release lists the reads of variables at a
 * name apart (flow-ir.ts).
 */

import type { Loop } from '../../../../../syntax/statements/loops.ts';
import type { SyntaxNode } from '../../../../../syntax/tree/index.ts';
import type { BlockId, Exit, Operation, ValueId } from '../../../../surface/flow/flow-ir.ts';

/** What releasing needs of the flow being built: adding operations and ending blocks. */
interface Releasing {
  readonly emit: (operation: Operation) => void;
  readonly end: (exit: Exit) => void;
  /** How many values the flow has made so far. */
  readonly made: () => number;
  /** The temporaries made since value `first`, the reads of variables at a name among them. */
  readonly temporariesSince: (first: number) => readonly ValueId[];
  /** Whether `value` is a read of a variable at a name. */
  readonly isRead: (value: ValueId) => boolean;
}

interface Scope {
  readonly node: SyntaxNode;
  /** How many values the flow had made where it opened. */
  readonly made: number;
  readonly variables: ValueId[];
}

/** Where an exit naming `scope` goes: past its end, or, for a loop, to its next pass. */
interface ExitTarget {
  readonly scope: Loop;
  readonly breakTo: BlockId;
  readonly continueTo: BlockId;
  /** How many scopes were open outside it, which its exits never release. */
  readonly depth: number;
}

export class Scopes {
  readonly #flow: Releasing;
  readonly #scopes: Scope[] = [];
  readonly #exits: ExitTarget[] = [];
  /** Values some scope releases, and temporaries released already: none is released again. */
  readonly #owned = new Set<ValueId>();

  constructor(flow: Releasing) {
    this.#flow = flow;
  }

  /** Runs `build` in a scope of `node`'s, ending it where `build` ends. */
  inScope<Result>(node: SyntaxNode, build: () => Result): Result {
    this.#scopes.push({ node, made: this.#flow.made(), variables: [] });
    const result = build();
    const scope = this.#scopes.pop() as Scope;
    this.release(scope.variables, scope.node);
    return result;
  }

  /**
   * Ends what the innermost scope declared so far, on a path leaving it early, releasing `also`, a
   * header's temporaries, with its variables.
   */
  leave(site: SyntaxNode, also: readonly ValueId[] = []): void {
    const scope = this.#scopes.at(-1);
    if (scope !== undefined) {
      this.release([...scope.variables, ...also], site);
    }
  }

  /** A name bound through several paths still occupies one variable in its block. */
  declare(variable: ValueId): void {
    this.#owned.add(variable);
    const scope = this.#scopes.at(-1);
    if (scope !== undefined && !scope.variables.includes(variable)) {
      scope.variables.push(variable);
    }
  }

  /** The loop's exits leave every block opened within it. */
  withExits<Result>(
    scope: Loop,
    breakTo: BlockId,
    continueTo: BlockId,
    build: () => Result,
  ): Result {
    const depth = this.#scopes.length;
    this.#exits.push({ scope, breakTo, continueTo, depth });
    const result = build();
    this.#exits.pop();
    return result;
  }

  /** Release every scope left by this jump, then continue at its loop target. */
  exit(scope: Loop | undefined, kind: 'break' | 'continue', site: SyntaxNode): void {
    const target = this.#exits.findLast((each) => each.scope === scope);
    const to = kind === 'break' ? target?.breakTo : target?.continueTo;
    if (target === undefined || to === undefined) {
      this.#flow.end({ kind: 'stop' });
      return;
    }
    const ended = new Set<ValueId>();
    for (const left of this.#scopes.slice(target.depth).toReversed()) {
      const pending = this.#flow
        .temporariesSince(left.made)
        .filter((value) => !(this.#owned.has(value) || ended.has(value)));
      for (const value of pending) {
        ended.add(value);
      }
      this.release(pending, site);
      this.release(left.variables, site);
    }
    this.#flow.end({ kind: 'goto', to });
  }

  /**
   * Of `values`, the temporaries a construct computed, those no scope releases and nothing has
   * released yet, now released where the construct releases them, each once.
   */
  claim(values: readonly ValueId[]): readonly ValueId[] {
    const claimed = values.filter((value) => !this.#owned.has(value));
    for (const value of claimed) {
      this.#owned.add(value);
    }
    return claimed;
  }

  /** Releases `values` at `site`, if there are any, the reads at a name among them apart. */
  release(values: readonly ValueId[], site: SyntaxNode): void {
    if (values.length > 0) {
      this.#flow.emit(this.#released(values, site));
    }
  }

  #released(values: readonly ValueId[], site: SyntaxNode): Operation {
    const { isRead } = this.#flow;
    return {
      op: 'release',
      site,
      values: values.filter((value) => !isRead(value)),
      reads: values.filter(isRead),
      reason: 'end',
    };
  }
}
