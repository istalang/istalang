/** The docs are the pages the list names: one missing from either side stops the build. */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LoaderContext } from 'astro/loaders';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { sections } from './page-list.ts';
import { pagesLoader } from './pages-loader.ts';
import { slugsOf } from './sections.ts';

const slugs = sections.filter(({ kind }) => kind !== 'Standard library').flatMap(slugsOf);
let website = '';

const write = (file: string, text: string) => {
  const path = join(website, 'src/content/docs', file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

beforeEach(() => {
  website = mkdtempSync(join(tmpdir(), 'website-'));
  for (const slug of slugs) {
    write(`${slug}.md`, `---\ntitle: ${slug}\ndescription: What is it?\n---\n\nText of ${slug}.\n`);
  }
});

afterEach(() => {
  rmSync(website, { recursive: true, force: true });
});

interface StoredPage {
  readonly data: unknown;
  readonly body?: string | undefined;
}

/** What the loader stores of the site at `website`, by id. */
async function loaded() {
  const stored = new Map<string, StoredPage>();
  await pagesLoader().load({
    config: { root: pathToFileURL(`${website}/`) },
    store: {
      clear: () => stored.clear(),
      set: (entry: StoredPage & { readonly id: string }) => stored.set(entry.id, entry),
    },
    parseData: ({ data }: { data: unknown }) => Promise.resolve(data),
    renderMarkdown: (html: string) => Promise.resolve({ html }),
    generateDigest: String,
  } as unknown as LoaderContext);
  return stored;
}

it('loads each written page with its front-matter apart, and the std’s beside them', async () => {
  const stored = await loaded();
  expect(stored.get('start/install')).toMatchObject({
    data: { title: 'start/install', description: 'What is it?' },
    body: 'Text of start/install.\n\n## Next\n\n- [start/quickstart](/start/quickstart/): What is it?',
  });
  expect(slugs.filter((slug) => !stored.has(slug))).toEqual([]);
  expect(stored.get('std/json')?.body).toContain('## Functions');
});

it('refuses a page the list lacks', async () => {
  write('start/extra.md', '---\ntitle: Extra\ndescription: Why?\n---\n');
  await expect(loaded()).rejects.toThrow('start/extra.md is not in the page list');
});

it('refuses a listed page that is not there', async () => {
  rmSync(join(website, 'src/content/docs/start/tour.md'));
  await expect(loaded()).rejects.toThrow('there is no start/tour.md');
});

it('names the line of its file where an example is wrong', async () => {
  write(
    'start/tour.md',
    '---\ntitle: Tour\ndescription: What?\n---\n\n```ista statements\nmissing()\n```\n',
  );
  await expect(loaded()).rejects.toThrow('start/tour.md:7: error');
});
