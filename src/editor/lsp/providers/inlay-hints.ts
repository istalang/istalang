/** Inlay hints (editor/language-service/inlay-hints.ts), as LSP's type hints. */

import { InlayHintKind } from 'vscode-languageserver/node';
import { lineMapOf } from '../../../foundation/text/line-map.ts';
import { inlayHintsIn } from '../../language-service/inlay-hints.ts';
import { spanOf } from '../locations.ts';
import type { Provider } from './provider.ts';

export const inlayHints: Provider = {
  capabilities: { inlayHintProvider: true },
  register: (connection, projects) => {
    connection.languages.inlayHint.on(({ textDocument, range }) => {
      const { workspace, documents } = projects.of(textDocument.uri);
      const module = documents.moduleOf(textDocument.uri);
      const source = workspace.treeOf(module)?.source;
      if (source === undefined) {
        return [];
      }
      const lines = lineMapOf(source);
      return inlayHintsIn(workspace.program, module, spanOf(source, range)).map(
        ({ offset, label }) => {
          const { line, column } = lines.positionAt(offset);
          return { position: { line, character: column }, label, kind: InlayHintKind.Type };
        },
      );
    });
  },
};
