/**
 * Colours `ista` code blocks with the compiler's own reading of them (`istalang/documentation`),
 * inside Expressive Code, whose frames, titles and copy button they keep. An `error` example's
 * frame says so.
 *
 * *Rejected: the VS Code grammar in Shiki.* It is incomplete, and guesses from patterns what the
 * compiler knows, such as whether `<` compares or opens type arguments.
 */

import { definePlugin, InlineStyleAnnotation } from 'astro-expressive-code';
import { addClassName } from 'astro-expressive-code/hast';
import { coloredRanges } from './colored-ranges.ts';

const refused = /\berror \d+/u;

export function istalangCodeBlocks() {
  return definePlugin({
    name: 'istalang',
    hooks: {
      performSyntaxAnalysis: ({ codeBlock }) => {
        if (codeBlock.language !== 'ista') {
          return;
        }
        for (const [index, ranges] of coloredRanges(codeBlock.code).entries()) {
          for (const { start, end, color } of ranges) {
            codeBlock.getLine(index)?.addAnnotation(
              new InlineStyleAnnotation({
                color,
                inlineRange: { columnStart: start, columnEnd: end },
                renderPhase: 'earliest',
              }),
            );
          }
        }
      },
      postprocessRenderedBlock: ({ codeBlock, renderData }) => {
        if (codeBlock.language === 'ista' && refused.test(codeBlock.meta)) {
          addClassName(renderData.blockAst, 'refused');
        }
      },
    },
  });
}
