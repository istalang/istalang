// Runs the scenario (scenario.mjs) over a build `build.sh` wrote, on this checkout's built runtime
// (`npm run build`), printing each step.
// Usage: ./build.sh <dir> && node run.mjs <dir>
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { format } from 'node:util';
import { scenario } from './scenario.mjs';

const dist = new URL('../../dist/', import.meta.url);
const { createRuntime } = await import(new URL('runtime/host/index.js', dist).href);
const { memoryStore } = await import(new URL('runtime/store.js', dist).href);
const { stdNatives } = await import(new URL('stdlib/natives.js', dist).href);
const dir = path.resolve(process.argv[2] ?? '/tmp/hosted-app');
const live = (await import(path.join(dir, 'whole.mjs'))).default;
const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')).body;
await scenario({
  createRuntime,
  memoryStore,
  stdNatives,
  live,
  whole: read('whole.json'),
  wiring: read('wiring.json').constants,
  // What console.log prints, to stdout without the console.
  log: (...parts) => process.stdout.write(`${format(...parts)}\n`),
});
