/**
 * The examples' dev server, preview and build: one Vite root over every example examples.ts finds,
 * each page a document of its own.
 *
 * - **Pages are apart:** each is its own `index.html`, a page load from the others, never a route in
 *   a shared app, so no stylesheet, `:root` variable or global state crosses between examples. An
 *   example's CSS scans its own folder only (`@import "tailwindcss" source(…)`), since a root-wide
 *   scan would put every example's classes in every stylesheet.
 * - **A backend** is a page's `server.ts` exporting `startBackend(): Connect.NextHandleFunction`,
 *   typed with Vite's own `Connect`, a package type the example may import where it may import
 *   nothing of the hosting. It is mounted at `/<folder>/api/` in the dev server and in `vite
 *   preview` (`npm run start`) alike: one process serves pages and backends, with no proxy and no
 *   second server to start. Node loads it itself (type stripping), as it would run in production.
 *   A server of the package's own (a `serve.ts` serving the build and mounting the backends) was
 *   rejected: `vite preview` already serves the build, with the same middleware hook as the dev
 *   server, so a second server would only repeat it.
 * - **The landing page** lists the pages as links written into `index.html` at serve and build time
 *   (`<!-- examples -->`): plain HTML, needing no script of its own.
 * - **The browser shims** (`browserConfig`): `istalang/live` needs Node's `buffer` and `util` in a
 *   browser (its Definition encoding, avsc, uses them; src/live/browser-bundle.test.ts), so their
 *   browser ports are aliased by name. `util`'s port reads `process.env.NODE_DEBUG` as it loads, the
 *   one `process` read on avsc's path, so that is defined rather than a whole `process` shimmed.
 * - `istalang` is linked from the repository's root, above this folder; Vite's default `fs.allow`,
 *   the workspace root, already lets the dev server serve it.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { type Connect, defineConfig, mergeConfig, type Plugin, type UserConfig } from 'vite';
import { buildFolder, type ExamplePage, examplePages } from './examples.ts';

/** What a page's `server.ts` exports: its backend, started once per server. */
interface ExampleServer {
  readonly startBackend: () => Connect.NextHandleFunction;
}

const escapeHtml = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** The landing page's list of pages, as HTML. */
const pageLinks = (pages: readonly ExamplePage[]): string =>
  pages
    .map(({ folder, title }) => `<li><a href="/${folder}/">${escapeHtml(title)}</a></li>`)
    .join('\n');

/** Each page's backend, started, by the path it is mounted at. */
function startedBackends(
  root: string,
): Promise<readonly (readonly [string, Connect.NextHandleFunction])[]> {
  const started = examplePages(root)
    .map(({ folder }) => ({ folder, server: join(root, folder, 'server.ts') }))
    .filter(({ server }) => existsSync(server))
    .map(async ({ folder, server }) => {
      const { startBackend } = (await import(pathToFileURL(server).href)) as ExampleServer;
      return [`/${folder}/api`, startBackend()] as const;
    });
  return Promise.all(started);
}

/** Lists the pages on the landing page and mounts every backend, served or previewed. */
function examplesPlugin(root: string): Plugin {
  const mount = async (middlewares: Connect.Server) => {
    for (const [path, backend] of await startedBackends(root)) {
      middlewares.use(path, backend);
    }
  };
  return {
    name: 'istalang-examples',
    transformIndexHtml: {
      order: 'pre',
      handler: (html, { path }) =>
        path === '/index.html'
          ? html.replace('<!-- examples -->', pageLinks(examplePages(root)))
          : html,
    },
    configureServer: (server) => mount(server.middlewares),
    configurePreviewServer: (server) => mount(server.middlewares),
  };
}

/** What every page needs to run in a browser: React, Tailwind, and `istalang/live`'s shims. */
export const browserConfig: UserConfig = {
  plugins: [react(), tailwindcss()],
  resolve: { alias: { buffer: 'buffer/', util: 'util/' } },
  define: { 'process.env.NODE_DEBUG': 'false' },
};

/** The config serving and building the package at `root`: the landing page and every page. */
export function examplesConfig(root: string): UserConfig {
  const input = Object.fromEntries([
    ['index', join(root, 'index.html')],
    ...examplePages(root).map(({ folder }) => [folder, join(root, folder, 'index.html')]),
  ]);
  return mergeConfig(browserConfig, {
    root,
    plugins: [examplesPlugin(root)],
    build: { outDir: buildFolder, emptyOutDir: true, rolldownOptions: { input } },
  } satisfies UserConfig);
}

export default defineConfig(examplesConfig(import.meta.dirname));
