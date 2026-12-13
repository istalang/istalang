/**
 * A scope releases the locals it owns on normal or early exit (§7.1, §16). A statement owns
 * its temporaries and a loop its header; an early exit releases unclaimed temporaries and
 * the locals in each scope it leaves, innermost first. A release lists the reads of variables at a
 * name apart (flow-ir.ts `namedReads`).
 */

import type { Loop } from '../../../../../syntax/statements/loops.ts';
import type { SyntaxNode } from '../../../../../syntax/tree/index.ts';
import type { BlockId, Exit, Operation, ValueId } from '../../../../surface/flow/flow-ir.ts';

/**
 * What a construct made that its end releases: its temporaries, and apart the reads of variables
 * at a name, which end nothing but a read holding its value (flow-ir.ts `namedReads`).
 */
export interface Made {
  readonly temporaries: readonly ValueId[];
  readonly namedReads: readonly ValueId[];
}

/** What releasing needs of the flow being built: adding operations and ending blocks. */
interface Releasing {
  readonly emit: (operation: Operation) => void;
  readonly end: (exit: Exit) => void;
  /** How many values the flow has made so far. */
  readonly made: () => number;
  /** What the flow made since value `first`. */
  readonly madeSince: (first: number) => Made;
}

const nothingMade: Made = { temporaries: [], namedReads: [] };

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
   * Ends what the innermost scope declared so far, on a path leaving it early, releasing `also`,
   * what a header made, with its variables.
   */
  leave(site: SyntaxNode, also: Made = nothingMade): void {
    const scope = this.#scopes.at(-1);
    if (scope !== undefined) {
      this.releaseMade({ ...also, temporaries: [...scope.variables, ...also.temporaries] }, site);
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
    const pending = (values: readonly ValueId[]) =>
      values.filter((value) => !(this.#owned.has(value) || ended.has(value)));
    for (const left of this.#scopes.slice(target.depth).toReversed()) {
      const made = this.#flow.madeSince(left.made);
      const unclaimed = {
        temporaries: pending(made.temporaries),
        namedReads: pending(made.namedReads),
      };
      for (const value of [...unclaimed.temporaries, ...unclaimed.namedReads]) {
        ended.add(value);
      }
      this.releaseMade(unclaimed, site);
      this.release(left.variables, site);
    }
    this.#flow.end({ kind: 'goto', to });
  }

  /**
   * Of what a construct made, what no scope releases and nothing has released yet, now released
   * where the construct releases it, each once.
   */
  claim({ temporaries, namedReads }: Made): Made {
    const claimed = (values: readonly ValueId[]) => {
      const unowned = values.filter((value) => !this.#owned.has(value));
      for (const value of unowned) {
        this.#owned.add(value);
      }
      return unowned;
    };
    return { temporaries: claimed(temporaries), namedReads: claimed(namedReads) };
  }

  /** Releases `values`, a scope's variables or temporaries, at `site`, if there are any. */
  release(values: readonly ValueId[], site: SyntaxNode): void {
    this.releaseMade({ temporaries: values, namedReads: [] }, site);
  }

  /** Releases what a construct made at `site`, if it made any. */
  releaseMade({ temporaries, namedReads }: Made, site: SyntaxNode): void {
    if (temporaries.length > 0 || namedReads.length > 0) {
      this.#flow.emit({
        op: 'release',
        site,
        values: [...temporaries],
        namedReads: [...namedReads],
        reason: 'end',
      });
    }
  }
}
