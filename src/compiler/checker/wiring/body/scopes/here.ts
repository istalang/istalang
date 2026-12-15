/**
 * Where a body's checking stands, so work made now runs there later (`Here`): in the functions being
 * checked then, in the words of the sugar being checked, under the facts holding. A body's locals
 * and its scopes both hold work until what it waits for settles (body-locals.ts, body-scopes.ts),
 * and the body checker makes one from its parts (`hereOf`).
 */

/**
 * Runs work where it was made: in the functions being checked then, reporting in the words of the
 * sugar a node then being checked was built for (checker/constructs/desugaring/).
 */
export type Here = <Result>(work: () => Result) => Result;

/**
 * Where `body`'s checking stands now, to run work there later: in the functions being checked, in
 * the words of the sugar being checked, under the facts holding.
 */
export function hereOf<Frames, Facts>(body: {
  readonly functions: {
    readonly frames: Frames;
    readonly within: <R>(frames: Frames, work: () => R) => R;
  };
  readonly sugars: { readonly here: () => Here };
  readonly narrowing: {
    readonly current: Facts;
    readonly within: <R>(facts: Facts, work: () => R) => R;
  };
}): Here {
  const { frames } = body.functions;
  const words = body.sugars.here();
  const facts = body.narrowing.current;
  return (work) =>
    words(() => body.functions.within(frames, () => body.narrowing.within(facts, work)));
}
