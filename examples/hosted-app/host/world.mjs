// What the server and every browser share: one clock (a tick per call, so ids and times agree), the
// build's extern keys, the traffic counters, and how a person's runtime deploys the build.
const SEED_BYTES = 32;
const PREVIEW_CHARS = 200;

const big = (_key, value) => (typeof value === 'bigint' ? Number(value) : value);

/** A value as JSON (bigints as numbers), cut to `n` characters. */
export const j = (value, n = PREVIEW_CHARS) => JSON.stringify(value, big).slice(0, n);

/** The size of a value on the wire. */
export const bytes = (value) => JSON.stringify(value, big).length;

/** The key of a person's copy of a view. */
export const copyKey = (view, personId) => `${view} ${personId}`;

/** The times the fake store stamps its rows with. */
export const when = () => new Date(0).toISOString();

/**
 * Runs `step` over `items` one after the other, each starting once the last has finished: the
 * order of what reaches a copy is part of what the scenario shows.
 */
export function inOrder(items, step) {
  return items.reduce((done, item) => done.then(() => step(item)), Promise.resolve());
}

/** The world a server and its browsers live in, over one build (`live`, whose interface is `whole`). */
export function createWorld({ createRuntime, memoryStore, stdNatives, live, whole }) {
  let at = 0n;
  const clock = {
    now: () => at,
    until: (t) => {
      if (t > at) {
        at = t;
      }
      return Promise.resolve();
    },
  };
  return {
    now: () => at,
    /** The next tick of the clock. */
    tick() {
      at += 1n;
      return at;
    },
    traffic: { up: 0, down: 0, posts: 0 },
    /** The key of the one extern whose key includes `part`. */
    ext: (part) => whole.externs.find((e) => e.key.includes(part)).key,
    externKeys: whole.externs.map((e) => e.key),
    newStore: memoryStore,
    /** A runtime over `store` with the build deployed. */
    deploy: (store) =>
      createRuntime({
        natives: stdNatives,
        store,
        clock,
        seed: new Uint8Array(SEED_BYTES),
      }).deploy(live.compiled),
  };
}
