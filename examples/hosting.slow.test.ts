/**
 * The examples' hosting finds an example by its conventions alone (examples.ts, vite.config.ts): a
 * package holding a fixture example, a folder with no page, and the folders that are no example
 * (installed packages, the build's output, a hidden folder) lists, prepares, serves and previews
 * exactly what the conventions say, with no list of examples anywhere.
 *
 * The fixture package is built in the OS tmpdir from the real landing page; its example's backend
 * is a `server.ts` Node loads by stripping types, as it loads a real one.
 */

import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, createServer, type InlineConfig, preview } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../test/timeouts.ts';
import { exampleFolders, examplePages, preparationsOf, runPreparations } from './examples.ts';
import { examplesConfig } from './vite.config.ts';

const root = mkdtempSync(join(tmpdir(), 'examples-hosting-'));

/** Writes `text` to `path` under the fixture package, making its folders. */
function write(path: string, text: string): void {
  const file = join(root, path);
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, text);
}

/** The fixture package: a page with a backend, a folder with no page, and three non-examples. */
function writeFixture(): void {
  cpSync(join(import.meta.dirname, 'index.html'), join(root, 'index.html'));
  write(
    'package.json',
    JSON.stringify({
      private: true,
      type: 'module',
      scripts: {
        'fixture:prepare': "node -e \"require('node:fs').writeFileSync('fixture/prepared', '')\"",
        'gone:prepare': 'exit 1',
      },
    }),
  );
  write('fixture/index.html', '<!doctype html><title> Fixture page </title><p>fixture</p>');
  write(
    'fixture/server.ts',
    'export const startBackend = () => (request, response) => response.end(`pong ${request.url}`);',
  );
  write('plain/notes.md', 'An example with no page.');
  for (const notAnExample of ['node_modules', 'dist', '.hidden']) {
    write(`${notAnExample}/index.html`, '<title>not an example</title>');
  }
}

/** The fixture package's config, standing alone, served and previewed on free ports. */
const fixtureConfig = (): InlineConfig => ({
  ...examplesConfig(root),
  configFile: false,
  logLevel: 'silent',
  server: { port: 0 },
  preview: { port: 0 },
});

/** What `path` answers on the server listening at `address`. */
async function fetched(address: AddressInfo | string | null | undefined, path: string) {
  if (address === null || address === undefined || typeof address === 'string') {
    throw new Error('the server listens on no port');
  }
  const response = await fetch(`http://localhost:${address.port}${path}`);
  return response.text();
}

beforeAll(writeFixture);

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('the examples hosting', () => {
  it('finds the examples, and the pages among them', () => {
    expect(exampleFolders(root)).toEqual(['fixture', 'plain']);
    expect(examplePages(root)).toEqual([{ folder: 'fixture', title: 'Fixture page' }]);
  });

  it('prepares each example declaring a preparation, and no script of another name', () => {
    expect(preparationsOf(root)).toEqual(['fixture:prepare']);
    runPreparations(root);
    expect(existsSync(join(root, 'fixture/prepared'))).toBe(true);
  });

  it('lists the pages on the landing page and mounts each backend', {
    timeout: longTestTimeout,
  }, async () => {
    const server = await createServer(fixtureConfig());
    await server.listen();
    try {
      const address = server.httpServer?.address();
      const landing = await fetched(address, '/');
      expect(landing).toContain('<li><a href="/fixture/">Fixture page</a></li>');
      expect(landing).not.toContain('not an example');
      expect(await fetched(address, '/fixture/')).toContain('<p>fixture</p>');
      expect(await fetched(address, '/fixture/api/ping')).toBe('pong /ping');
    } finally {
      await server.close();
    }
  });

  it('builds every page, and previews them with their backends', {
    timeout: longTestTimeout,
  }, async () => {
    await build(fixtureConfig());
    const server = await preview(fixtureConfig());
    try {
      const address = server.httpServer.address();
      expect(await fetched(address, '/')).toContain('<a href="/fixture/">Fixture page</a>');
      expect(await fetched(address, '/fixture/')).toContain('<p>fixture</p>');
      expect(await fetched(address, '/fixture/api/ping')).toBe('pong /ping');
    } finally {
      await server.close();
    }
  });
});
