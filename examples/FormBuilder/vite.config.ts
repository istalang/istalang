/**
 * The example app's dev server and build.
 *
 * - `istalang` is the root package, linked from outside this folder, so the dev server may serve
 *   files above it.
 * - `istalang/live` needs Node's `buffer` and `util` shimmed in a browser (its Definition encoding,
 *   avsc, uses them; src/live/browser-bundle.test.ts): the packages that are their browser ports.
 *   `util`'s port reads `process.env.NODE_DEBUG` as it loads, the one `process` read on the path
 *   avsc takes, so it is defined rather than a whole `process` shimmed.
 */

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { buffer: 'buffer/', util: 'util/' } },
  define: { 'process.env.NODE_DEBUG': 'false' },
  server: { fs: { allow: ['../..'] } },
});
