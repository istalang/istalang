/**
 * Host calls on turns of their own (§17.3). A world's work runs synchronously to its end once begun
 * (../durable-world.ts), and a host's extern runs inside it, halfway through the segment calling
 * it. So every host call that runs code starts on a turn of its own, never inside a world's work, a
 * call an extern makes included. Each runs in a world of its own (hosting.ts), so calls on one
 * instance see one another only through the store: running them one after another is the host's
 * (activation.ts).
 */

/** What `call`, a host's call into the world, gives, run on a turn of its own. */
export async function hostTurn<Result>(call: () => Result | Promise<Result>): Promise<Result> {
  await Promise.resolve();
  return await call();
}
