/**
 * What the grader and its worker process say to each other (worker.ts says why there is one).
 */

/** What the grader asks of the package in a folder. */
export type Request =
  | { readonly kind: 'check'; readonly folder: string }
  | { readonly kind: 'test'; readonly folder: string; readonly modules: readonly string[] };

/** An error the compiler reported. */
export interface CompileError {
  readonly code: number;
  readonly message: string;
}

/** What `ista check` gives. */
export interface Checked {
  /** What it prints, empty when there is nothing to say. */
  readonly output: string;
  readonly errors: readonly CompileError[];
}

/** One test that failed, and what it said. */
export interface FailedTest {
  readonly title: string;
  readonly message: string;
}

export type Tested =
  | { readonly kind: 'ran'; readonly passed: number; readonly failed: readonly FailedTest[] }
  /** The tests don't compile with the package they test. */
  | { readonly kind: 'refused'; readonly output: string }
  | { readonly kind: 'noTests' };

export type Response =
  | { readonly kind: 'ready' }
  | { readonly kind: 'checked'; readonly checked: Checked }
  | { readonly kind: 'tested'; readonly tested: Tested };
