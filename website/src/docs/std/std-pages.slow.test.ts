/** The std's pages show everything the std offers, each declaration once. */

import { describeStd, examplesOf } from 'istalang/documentation';
import { describe, expect, it } from 'vitest';
import { sectionOf, sectionsWith, slugsOf } from '../sections.ts';
import { stdPages } from './std-pages.ts';

const pages = stdPages();

const bodyOf = (slug: string) => pages.find((page) => page.slug === slug)?.body ?? '';

/** Ends as a sentence does. */
const sentence = /\.$/u;

describe('the std’s pages', () => {
  it('show each declaration once, but another name of one, which its page names', () => {
    // Heads one after another share the line break between them, so each is doubled to be counted.
    const doubled = (text: string) => text.replaceAll('\n', '\n\n');
    const bodies = doubled(pages.map(({ body }) => body).join('\n'));
    const offered = describeStd()
      .flatMap(({ declarations }) => declarations)
      .filter(({ aliasFor }) => aliasFor === undefined);
    const shownTimes = (head: string) => bodies.split(`\n${doubled(head)}\n`).length - 1;
    // Two modules may each declare a function of one head, such as `create()`.
    const homes = Map.groupBy(offered, ({ head }) => head);
    const wrong = [...homes].flatMap(([head, declarations]) => {
      const owners = new Set(declarations.map(({ declaredIn, name }) => `${declaredIn} ${name}`));
      const times = shownTimes(head);
      return times === owners.size ? [] : [`${head}, shown ${times} times`];
    });
    expect(wrong).toEqual([]);
  });

  it('gather a type’s functions from every module, and link there from each', () => {
    expect(bodyOf('std/types/string')).toContain('## padStart');
    expect(bodyOf('std/types/string')).toContain('## String.fromJson');
    expect(bodyOf('std/strings')).toContain('[String](/std/types/string/): ');
    expect(bodyOf('std/strings')).not.toContain('# padStart');
  });

  it('each stand in the one section its folder names', () => {
    const slugs = pages.map(({ slug }) => slug);
    const std = sectionsWith(slugs).filter(({ kind }) => kind === 'Standard library');
    expect(std.flatMap(slugsOf)).toEqual(slugs);
    expect(sectionOf('std/types/array').label).toBe('Built-in types');
    expect(sectionOf('std/json').label).toBe('Standard modules');
  });

  it('are described, and hold no code fence left open', () => {
    for (const { slug, description, body } of pages) {
      expect(description, slug).toMatch(sentence);
      expect(() => examplesOf(body, slug)).not.toThrow();
    }
  });
});
