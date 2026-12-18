/** A call the page made failing (a request the backend refused, a lost connection), as it tells the person. */

/** What a failed call tells the person. */
export const failure = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
