/** Compiled RE2 programs and their diagnostics depend only on the pattern. Runtime operations
 * and compile-time literal validation share this bounded cache. */
import { LRUCache } from 'lru-cache';
import { RE2JS, RE2JSException } from 're2js';
import { memo } from '../../foundation/structures/memo/index.ts';

/**
 * Each pattern's compiled program, or what is wrong with it: enough for a program's own patterns,
 * bounded for the ones that come from outside.
 */
const compiled = new LRUCache<string, RE2JS | string>({ max: 256 });

/** The compiled program of `pattern`, or what is wrong with it. */
export function compile(pattern: string): RE2JS | string {
  return memo(compiled, pattern, () => {
    try {
      return RE2JS.compile(pattern);
    } catch (error) {
      if (error instanceof RE2JSException) {
        return error.message;
      }
      throw error;
    }
  });
}

export function regexProblem(pattern: string): string | undefined {
  const result = compile(pattern);
  return typeof result === 'string' ? result : undefined;
}
