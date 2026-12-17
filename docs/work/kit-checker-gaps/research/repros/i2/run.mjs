// Host: start the parent in context "p", then end its spawned child "p/1" through a call into it.
import path from 'node:path';
const ista = '/Users/arash/Projects/istalang';
const { createRuntime } = await import(path.join(ista, 'dist/runtime/host/index.js'));
const { memoryStore } = await import(path.join(ista, 'dist/runtime/store.js'));
const { stdNatives } = await import(path.join(ista, 'dist/stdlib/natives.js'));
const live = (await import(path.resolve('main.mjs'))).default;
const useJob = process.argv[2] === 'job';
let at = 0n;
const clock = { now: () => at, until: (t) => { if (t > at) at = t; return Promise.resolve(); } };
const program = createRuntime({ natives: stdNatives, store: memoryStore(), clock, seed: new Uint8Array(32) }).deploy(live.compiled);
const call = (ctx, id, start, args, create = false) => program.activate(ctx, { call: { id, start, arguments: args, create }, externs: {}, now: ++at });
await call('p', 'c1', '/pkg/main.parent(Bool)', [useJob], true);
const a = await call('p/1', 'c2', '/pkg/main.send(Bool)', [false]);
console.log(useJob ? 'with a job:' : 'without a job:', JSON.stringify(a.answers), a.state.kind);
