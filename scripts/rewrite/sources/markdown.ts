/**
 * The Istalang sources of a document, the spec's, a page or the skill: its fenced examples, read from
 * the text in hand by the reader that checks them (src/documentation/), so the rewriter reaches
 * exactly the code that is checked, by the one rule that finds it.
 *
 * Each code line maps to where the extractor found it in the document. A line break an edit writes
 * takes the fence's indentation, so new lines stay inside the fence.
 */

import type { Example } from '../../../src/documentation/examples.ts';
import { examplesOf } from '../../../src/documentation/index.ts';
import { type Embed, type Embedding, embeddingOf } from '../embedding.ts';

/** The examples `contents`, the document at `path`, holds. */
export const embedMarkdown: Embed = (path, contents) => ({
  embeddings: exampleEmbeddings(path, contents, 0),
  skipped: [],
});

/** The examples of `text`, Markdown standing at offset `at` of the file at `path`. */
export function exampleEmbeddings(path: string, text: string, at: number): readonly Embedding[] {
  return examplesOf(text, path).map((example) => exampleEmbedding(example, at));
}

function exampleEmbedding({ code, codeStarts, indentation }: Example, at: number): Embedding {
  const offsets = code
    .split('\n')
    .flatMap((line, index) =>
      Array.from(
        { length: line.length + 1 },
        (_, column) => at + (codeStarts[index] ?? 0) + column,
      ),
    );
  const spell = (text: string): string => text.replaceAll('\n', `\n${indentation}`);
  return embeddingOf(offsets[0] ?? 0, [{ kind: 'spelled', text: code, offsets, spell }]);
}
