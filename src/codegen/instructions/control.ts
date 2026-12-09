/**
 * Control as a line writes it (instructions/index.ts): going on at a position through `pc`,
 * recorded in the entry's `jumps` so the entry places a case there (../entry.ts), and nothing where
 * the position is the next instruction's, which control falls into.
 */

/**
 * Goes on at `target`, through `pc`; ending the line of the instruction before `next`, nothing where
 * `target` is `next`, which control falls into.
 */
export function goTo(jumps: Set<number>, target: number, next?: number): string {
  if (target === next) {
    return '';
  }
  goesThrough(jumps, [target]);
  return `pc = ${target}; continue;`;
}

/** Records that a line goes to each of `targets` through `pc`, so each is a case. */
export function goesThrough(jumps: Set<number>, targets: readonly number[]): void {
  for (const target of targets) {
    jumps.add(target);
  }
}

/** `then` where `condition` holds; nothing where `then` is nothing. */
export function when(condition: string, then: string): string {
  return then.trim() === '' ? '' : `if (${condition}) { ${then.trim()} }`;
}
