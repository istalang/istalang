/**
 * Every help the kit declares reaches an editor, not only Button's (doc-hover.slow.test.ts): in
 * each generated module and in `when`'s hand-written one, hovering a declaration that has a block
 * of `#` comments above it shows that block, whole. The kit is loaded as `ista check` loads it, and
 * every declaration with comments is swept, so a construct the language service stops reading
 * comments above (a generic header, an `extern`, a member after another) fails here by name.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hoverAt } from '../../../../../src/editor/language-service/hover/index.ts';
import { projectProgram } from '../../../../../src/editor/lsp/diagnostics.test-kit.ts';
import { moduleIdIn } from '../../../../../src/project/file-loader.test-kit.ts';
import { generated } from './generate.ts';

const uikit = join(import.meta.dirname, '../..');
const WHEN = 'layout/when/when.ista';

/** A line that declares something a comment above documents: a top-level declaration, or a member. */
const DECLARATION = /^(?:(?:extern fn|fn|struct|enum) (?<top>\w+)|(?: {2})(?<member>\w+)\b)/u;

/** A comment line, its words after the `#` and the one space. */
const COMMENT = /^\s*# ?(?<words>.*)$/u;

interface Documented {
  readonly file: string;
  readonly name: string;
  readonly offset: number;
  readonly comment: string;
}

/** Each declaration of `text` with a comment block directly above it, hovered at its name. */
function documentedIn(file: string, text: string): readonly Documented[] {
  const lines = text.split('\n');
  const found: Documented[] = [];
  let at = 0;
  let block: string[] = [];
  for (const line of lines) {
    const comment = COMMENT.exec(line)?.groups?.words;
    const declared = DECLARATION.exec(line)?.groups;
    const name = declared?.top ?? declared?.member;
    if (comment === undefined) {
      if (name !== undefined && block.length > 0) {
        found.push({
          file,
          name,
          offset: at + line.indexOf(name),
          comment: block.join('\n'),
        });
      }
      block = [];
    } else {
      block.push(comment);
    }
    at += line.length + 1;
  }
  return found;
}

const modules = [...generated().map(({ path }) => path), WHEN].filter((path) =>
  path.endsWith('.ista'),
);

const declarations = modules.flatMap((file) =>
  documentedIn(file, readFileSync(join(uikit, file), 'utf8')),
);

describe('the help every kit module declares, hovered', () => {
  const program = projectProgram(uikit);

  it('is swept over the whole kit, not a few modules', () => {
    expect(new Set(declarations.map(({ file }) => file)).size).toBeGreaterThan(50);
  });

  it.each(declarations.map((each) => [`${each.file} ${each.name}`, each] as const))(
    '%s shows the comments above it',
    (_name, { file, offset, comment }) => {
      const doc = hoverAt(program, moduleIdIn(join(uikit, file), uikit), offset)?.doc;
      expect(doc).toBe(comment);
    },
  );
});
