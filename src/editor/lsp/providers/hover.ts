/**
 * Hovers (editor/language-service/hover/index.ts), as Markdown: the code in a fenced block, a line
 * linking each declared type it names to its declaration, then what documents it.
 *
 * Text in a fenced block can't link, so the types link from a line of their own. Each runs the
 * client's `ista.openLocation` (client-protocol.ts), which reaches a std module's document too.
 */

import { MarkupKind } from 'vscode-languageserver/node';
import { programModule } from '../../../compiler/program/modules.ts';
import type { Program } from '../../../compiler/program/program.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { hoverAt } from '../../language-service/hover/index.ts';
import type { TypeLink } from '../../language-service/hover/type-links.ts';
import { openLocationTarget } from '../client-protocol.ts';
import { type Documents, documentOffset, rangeOf } from '../locations.ts';
import type { Provider } from './provider.ts';

export const hover: Provider = {
  capabilities: { hoverProvider: true },
  register: (connection, projects) => {
    connection.onHover((params) => {
      const project = projects.of(params.textDocument.uri);
      const { workspace, documents } = project;
      const at = documentOffset(project, params);
      const source = at && workspace.treeOf(at.module)?.source;
      const found = at && hoverAt(workspace.program, at.module, at.offset);
      if (source === undefined || found === undefined) {
        return;
      }
      const code = ['```ista', ...found.code, '```'].join('\n');
      const links = found.links.map((link) => linkText(documents, workspace.program, link));
      const sections = [code, links.length === 0 ? undefined : `Go to: ${links.join(' · ')}`];
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: [...sections, found.doc].filter((section) => section !== undefined).join('\n\n'),
        },
        range: rangeOf(source, found.span),
      };
    });
  },
};

/** `link` as a Markdown link to the name declaring its type (banner). */
function linkText(
  documents: Documents,
  program: Program,
  { module, name, text }: TypeLink,
): string {
  const { tree } = programModule(program, module);
  const { start } = rangeOf(tree.source, spanIn(tree, name.span));
  return `[${text}](${openLocationTarget([documents.uriOf(module), start.line, start.character])})`;
}
