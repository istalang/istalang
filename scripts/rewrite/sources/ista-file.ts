/**
 * An `.ista` file is one Istalang source, written out as it is, and the examples its docstrings
 * show are sources of their own, read as a document's are. A byte order mark is the file's and not
 * the source's; the engine accounts for the one `createSourceText` drops.
 *
 * A docstring whose fences don't read as examples, as a test of the language may hold on purpose, is
 * skipped with why, and the file around it is rewritten all the same.
 */

import { spanIn } from '../../../src/compiler/syntax/tree/positions.ts';
import { nodesUnder } from '../../../src/compiler/syntax/tree/traversal.ts';
import { type Embed, type Embedding, embeddingOf, type Skipped, verbatim } from '../embedding.ts';
import { readIsta } from '../pass.ts';
import { exampleEmbeddings } from './markdown.ts';

export const embedIsta: Embed = (path, contents) => {
  const embeddings: Embedding[] = [embeddingOf(0, [verbatim(contents, 0)])];
  const skipped: Skipped[] = [];
  const { source, tree } = readIsta(path, contents);
  const dropped = contents.length - source.text.length;
  for (const node of nodesUnder(tree, tree.root)) {
    if (node.kind === 'Docstring') {
      const { start, end } = spanIn(tree, node.span);
      const at = start + dropped;
      try {
        embeddings.push(...exampleEmbeddings(path, contents.slice(at, end + dropped), at));
      } catch (error) {
        skipped.push({ at, reason: error instanceof Error ? error.message : String(error) });
      }
    }
  }
  return { embeddings, skipped };
};
