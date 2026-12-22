/** Highlighting over every example the spec shows, and the paths a document's setup and std have. */

import { expect, it } from 'vitest';
import { specExamples } from '../../test/spec-examples.ts';
import { parseText } from '../compiler/parser/parse.test-kit.ts';
import { semanticTokensOf } from '../editor/language-service/semantic-tokens/semantic-tokens.ts';
import { highlight, setupPathOf } from './index.ts';

it("highlights each of the spec's examples as an editor does", () => {
  for (const { code } of specExamples) {
    expect(highlight(code)).toEqual(semanticTokensOf(parseText(code)));
  }
});

it("names a document's setup beside it", () => {
  expect(setupPathOf('docs/start/quick.start.mdx')).toBe('docs/start/quick.start.setup.ista');
  expect(setupPathOf('skills/istalang/SKILL.md')).toBe('skills/istalang/SKILL.setup.ista');
});
