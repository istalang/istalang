/** A quick fix applies the formatter’s name and label replacements, or explains why the call must be edited explicitly. */
import { CodeActionKind } from 'vscode-languageserver/node';
import { aliasFixesIn } from '../../../language-service/alias-spellings.ts';
import { rangeOf, spanOf } from '../../locations.ts';
import type { Provider } from '../provider.ts';

export const aliasFixes: Provider = {
  capabilities: { codeActionProvider: { codeActionKinds: [CodeActionKind.QuickFix] } },
  register: (connection, projects) => {
    connection.onCodeAction(({ textDocument, range, context }) => {
      const { workspace, documents } = projects.of(textDocument.uri);
      if (context.only !== undefined && !context.only.includes(CodeActionKind.QuickFix)) {
        return [];
      }
      const module = documents.moduleOf(textDocument.uri);
      const source = workspace.treeOf(module)?.source;
      if (source === undefined) {
        return [];
      }
      const selected = spanOf(source, range);
      return aliasFixesIn(workspace.program, module, selected).map(
        ({ name, target, edits, refusal }) => ({
          title: `Use '${target}' for '${name}'`,
          kind: CodeActionKind.QuickFix,
          ...(refusal === undefined
            ? {
                edit: {
                  changes: {
                    [textDocument.uri]: edits.map(({ span, text }) => ({
                      range: rangeOf(source, span),
                      newText: text,
                    })),
                  },
                },
              }
            : { disabled: { reason: refusal } }),
        }),
      );
    });
  },
};
