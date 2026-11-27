/**
 * How a native panics (§12): the Panic it throws for a bug in the program, the frames a panic
 * reports, and the engine limits every runtime turns into panics. It sits apart from the
 * capabilities so the seam and its capabilities stay acyclic.
 */

/**
 * Thrown by a native to panic the instance (§12), where its code stands, or at `trace` for a panic
 * raised again from elsewhere, as a context's panic is in the live code that called it (§17.1).
 */
export class Panic extends Error {
  override readonly name = 'Panic';
  readonly trace: string | undefined;

  constructor(message: string, options?: ErrorOptions & { readonly trace?: string }) {
    super(message, options);
    this.trace = options?.trace;
    const stack = wholeStack(`${this.name}: ${message}`);
    if (stack !== undefined) {
      this.stack = stack;
    }
  }
}

/**
 * The stack where it is read, every frame of it, under `heading`: the engine keeps only the
 * innermost few in an `Error` by default, which would cut a deep trace short (§12).
 */
export function wholeStack(heading: string): string | undefined {
  return stackSite(heading).stack;
}

/**
 * An `Error` keeping every frame of the stack where it is made, under `heading`, as a panic's
 * cause names where it happened: the engine writes its `stack` only once something reads it.
 */
export function stackSite(heading: string): Error {
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = Number.POSITIVE_INFINITY;
  try {
    return new Error(heading);
  } finally {
    Error.stackTraceLimit = limit;
  }
}

/** The panic `error` stands for: a Panic itself, or one for a limit the program ran into. */
export function panicOf(error: unknown): Panic | undefined {
  if (error instanceof Panic) {
    return error;
  }
  const limit = error instanceof RangeError ? limits.get(error.message) : undefined;
  return limit === undefined ? undefined : new Panic(limit, { cause: error });
}

/** What V8's RangeError says once the host's stack runs out. */
const stackExhausted = 'Maximum call stack size exceeded';

/** Whether `error` is the host's stack running out, which the recursion panic stands for (§14). */
export function exhaustsStack(error: unknown): boolean {
  return error instanceof RangeError && error.message === stackExhausted;
}

/**
 * What each limit's RangeError says, as V8 words it, and what the panic says instead: a string, an
 * array or an integer larger than JavaScript can hold is a limit, not a bug (§12). The engine
 * says so only with a RangeError and its message, so the messages are matched here, the one place
 * every runtime reads them; any other RangeError is a bug and propagates.
 */
const limits = new Map([
  ['Invalid string length', 'The string would be longer than the runtime can hold.'],
  ['Invalid array length', 'The array would be longer than the runtime can hold.'],
  ['Maximum BigInt size exceeded', 'The integer would be larger than the runtime can hold.'],
  // Compiled code calls on the host's stack: recursion past it is the language's limit (§14).
  [stackExhausted, 'A call nests deeper than the runtime allows.'],
]);
