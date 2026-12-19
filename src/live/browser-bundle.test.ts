/**
 * What a browser bundle of the runtime library (`istalang/live`, program.ts) holds, bundled by the
 * build's bundler for the browser, and of what a host's tab in a browser imports besides
 * (examples/hosted-app/bridge/mirror/): the host runtime (`istalang/runtime`) over a store
 * (`istalang/store`) on the std's natives (`istalang/stdlib`), and the canonical JSON text its
 * documents cross as (`istalang/json`).
 *
 * - Of Node, every import of a built-in it can't resolve to a browser file is one a host must
 *   shim. One resolving to an npm package of the built-in's own name is such a shim, installed
 *   (the examples package installs `buffer` and `util`, which its workspace hoists), so it counts
 *   too. The list is exactly what avsc, the Definition's encoding (definition/formats/avro/),
 *   requires and its own package doesn't map for a browser: `buffer`, whose Buffers it reads and
 *   writes, and `util`, whose `inherits` builds its types. Anything more is a new cost of shipping
 *   the runtime to a browser, which this test makes a decision.
 * - Of codegen, `istalang/live` holds only the calling convention, which the run shares with the
 *   code it calls: a built program brings its code, so no emitter ships. The host runtime deploys
 *   Definitions too, which it compiles in-process, so a tab importing it ships the emitter.
 */

import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Rolldown } from 'tsdown';
import { expect, it } from 'vitest';
import { istaTextPlugin } from '../../scripts/ista-text-plugin.ts';
import { longTestTimeout } from '../../test/timeouts.ts';
import { compareOrdered } from '../foundation/language/values/order.ts';

const live = fileURLToPath(new URL('program.ts', import.meta.url));

/**
 * What a host's tab imports: a host runtime over a store, on the std's natives, the JSON text, and
 * the runtime's refusals.
 */
const tab = [
  '../runtime/host/index.ts',
  '../runtime/store.ts',
  '../stdlib/natives.ts',
  '../definition/formats/codec.ts',
  '../runtime/refusal.ts',
].map((entry) => fileURLToPath(new URL(entry, import.meta.url)));

const nodeScheme = /^node:/u;

/** The Node built-ins a browser bundle of `istalang/live` needs shimmed, and whose they are. */
const shimmed = ['buffer', 'util'];

/** What a browser bundle of `entry` reaches. */
interface Bundled {
  /** The Node built-ins its modules import and nothing resolves. */
  readonly nodeBuiltins: readonly string[];
  /** The files of the bundle's modules. */
  readonly modules: readonly string[];
}

/** Whether `id`, what the built-in `name` resolved to, is an npm package standing in for it. */
const isShim = (id: string, name: string) => id.includes(`/node_modules/${name}/`);

/** Bundles `entries` for a browser; what they reach. */
async function bundled(entries: string | readonly string[]): Promise<Bundled> {
  const reached = new Set<string>();
  const bundle = await Rolldown.rolldown({
    input: typeof entries === 'string' ? entries : [...entries],
    platform: 'browser',
    logLevel: 'silent',
    plugins: [
      istaTextPlugin(),
      {
        name: 'node-builtins-reached',
        async resolveId(source, importer) {
          const name = source.replace(nodeScheme, '');
          if (!builtinModules.includes(name)) {
            return null;
          }
          const resolved = await this.resolve(source, importer, { skipSelf: true });
          if (resolved !== null && !resolved.external && !isShim(resolved.id, name)) {
            return resolved;
          }
          reached.add(name);
          return { id: source, external: true };
        },
      },
    ],
  });
  // The bundler resolves imports as it generates the bundle.
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return {
    nodeBuiltins: [...reached].toSorted(compareOrdered),
    modules: output.flatMap((chunk) => (chunk.type === 'chunk' ? chunk.moduleIds : [])),
  };
}

const codegen = fileURLToPath(new URL('../codegen/', import.meta.url));

it('needs of Node exactly the built-ins avsc requires, and of codegen its calling convention', {
  timeout: longTestTimeout,
}, async () => {
  const { nodeBuiltins, modules } = await bundled(live);
  expect(nodeBuiltins).toEqual(shimmed);
  const ofCodegen = modules.flatMap((module) =>
    module.startsWith(codegen) ? [module.slice(codegen.length)] : [],
  );
  expect(ofCodegen).toEqual(['calling-convention.ts']);
});

it("needs of Node, for a host's tab, exactly the built-ins avsc requires", {
  timeout: longTestTimeout,
}, async () => {
  expect((await bundled(tab)).nodeBuiltins).toEqual(shimmed);
});
