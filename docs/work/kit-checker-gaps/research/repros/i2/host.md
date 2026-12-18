---
description: p2l I2 repro host script — copy to run.mjs beside the built main.mjs
last_updated: 2026-12-18
---
# I2 host

`ista build main.ista --out main.mjs`, save the block as `run.mjs`, then `node run.mjs job` (crash) or `node run.mjs` (fine).

```js
// Host: start the parent in context "p", then end its spawned child "p/1" through a call into it.
import path from 'node:path';
import process from 'node:process';

const ista = '/Users/arash/Projects/istalang';
const { createRuntime } = await import(path.join(ista, 'dist/runtime/host/index.js'));
const { memoryStore } = await import(path.join(ista, 'dist/runtime/store.js'));
const { stdNatives } = await import(path.join(ista, 'dist/stdlib/natives.js'));
const live = (await import(path.resolve('main.mjs'))).default;
const useJob = process.argv[2] === 'job';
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
const seedBytes = 32;
const program = createRuntime({
  natives: stdNatives,
  store: memoryStore(),
  clock,
  seed: new Uint8Array(seedBytes),
}).deploy(live.compiled);
const call = (ctx, request) => {
  at += 1n;
  return program.activate(ctx, { call: request, externs: {}, now: at });
};
await call('p', { id: 'c1', start: '/pkg/main.parent(Bool)', arguments: [useJob], create: true });
const answered = await call('p/1', {
  id: 'c2',
  start: '/pkg/main.send(Bool)',
  arguments: [false],
  create: false,
});
process.stdout.write(
  `${useJob ? 'with a job:' : 'without a job:'} ${JSON.stringify(answered.answers)} ${answered.state.kind}\n`,
);
```
