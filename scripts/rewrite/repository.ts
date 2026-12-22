/**
 * Where the repository's Istalang sources are: each kind of file that holds them, the files of each
 * kind, and how a file of the kind holds its sources. A new kind of file is one entry here.
 *
 * - `.ista` modules under `src/`, `test/`, `examples/`, `website/programs/` and the skill benchmark's
 *   packages; a generated `*.gen.ista` is its generator's output, rewritten by running the generator
 *   again. The setups beside documents too, and the examples in a module's docstrings.
 * - The fenced examples of the spec and the guide, and of every document whose examples are checked.
 * - The literals of the TypeScript tests and test kits under `src/` and `test/`, and of the cyclic
 *   programs `test/` shares.
 */

import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { documentsIn, setupsIn } from '../../test/documents.ts';
import { specDocumentsIn } from '../../test/spec-examples.ts';
import type { Embed } from './embedding.ts';
import { type FileRewrite, rewriteFile } from './engine.ts';
import type { Pass } from './pass.ts';
import { embedIsta } from './sources/ista-file.ts';
import { embedMarkdown } from './sources/markdown.ts';
import { embedTypeScript } from './sources/typescript/index.ts';

interface SourceKind {
  /** The files of the kind, relative to the repository's root. */
  readonly filesIn: (root: string) => readonly string[];
  readonly embed: Embed;
}

const generated = '.gen.ista';

const sourceKinds = {
  ista: {
    filesIn: (root) => [
      ...globSync('{src,test,examples,website/programs,scripts/skill-bench}/**/*.ista', {
        cwd: root,
      }).filter((path) => !path.endsWith(generated)),
      ...setupsIn(root),
    ],
    embed: embedIsta,
  },
  markdown: {
    filesIn: (root) => [...specDocumentsIn(root), ...documentsIn(root)],
    embed: embedMarkdown,
  },
  typescript: {
    filesIn: (root) =>
      globSync(
        [
          '{src,test}/**/*.{test,test-kit,bench}.ts',
          'scripts/profile/inputs.ts',
          'test/cyclic-programs/*.ts',
        ],
        {
          cwd: root,
        },
      ),
    embed: embedTypeScript,
  },
} satisfies Record<string, SourceKind>;

export type SourceKindName = keyof typeof sourceKinds;

/** A file's rewrite, with the kind of file it is. */
export interface KindedRewrite extends FileRewrite {
  readonly kind: SourceKindName;
}

/** `pass` run over every source of the repository at `root`, file by file in path order. */
export function rewriteRepository(root: string, pass: Pass): readonly KindedRewrite[] {
  return Object.entries(sourceKinds).flatMap(([kind, { filesIn, embed }]) =>
    filesIn(root)
      .toSorted()
      .map((path) => ({
        kind: kind as SourceKindName,
        ...rewriteFile(path, readFileSync(join(root, path), 'utf8'), embed, pass),
      })),
  );
}
