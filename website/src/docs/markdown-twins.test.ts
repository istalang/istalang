/**
 * What agents read says what the pages say: a page's Markdown twin, `llms.txt` and `llms-full.txt`,
 * over pages of several sections handed over in no order, one of them a stub.
 */

import { describe, expect, it } from 'vitest';
import { everyPage, type Page, pageIndex, pageMarkdown } from './markdown-twins.ts';

const page = (id: string, title: string, stub = false): Page => ({
  id,
  body: stub ? '' : `Text of ${title}.`,
  data: { title, description: `Answer of ${title}.`, stub },
});

const pages = [
  page('tools/cli', 'Command'),
  page('std/json', 'json'),
  page('start/tour', 'Tour', true),
  page('std/types/array', 'Array'),
  page('start/install', 'Install'),
];

/** The written pages, as the sidebar orders them: the std's before the tools'. */
const written = ['Install', 'Array', 'json', 'Command'];

describe('the docs as Markdown', () => {
  it('gives a page its title, its answer and its whole text', () => {
    expect(pageMarkdown(page('start/install', 'Install'))).toBe(
      '# Install\n\n> Answer of Install.\n\nText of Install.\n',
    );
    expect(pageMarkdown(page('start/tour', 'Tour', true))).toContain("isn't written yet");
  });

  it('lists each written page in llms.txt at its twin’s address, in the sidebar’s order', () => {
    const index = pageIndex(pages);
    const entry = /^- \[(?<title>.+?)\]\(https:\/\/istalang\.com\/(?<id>.+?)\.md\): /gmu;
    const listed = [...index.slice(index.indexOf('\n## ')).matchAll(entry)];
    expect(listed.map(({ groups }) => [groups?.title, groups?.id])).toEqual([
      ['Install', 'start/install'],
      ['Array', 'std/types/array'],
      ['json', 'std/json'],
      ['Command', 'tools/cli'],
    ]);
    expect(index).toContain('https://istalang.com/skill.md');
    expect(index).toContain('https://istalang.com/llms-full.txt');
  });

  it('holds every written page in llms-full.txt, as its twin has it', () => {
    const all = everyPage(pages);
    expect(all).not.toContain('Tour');
    const places = written.map((title) => all.indexOf(pageMarkdown(page('any', title))));
    expect(places.every((place) => place >= 0)).toBe(true);
    expect(places).toEqual(places.toSorted((one, other) => one - other));
  });
});
