/**
 * Quick fixes as code actions: the fixes of the diagnostics a request's range touches
 * (language-service/quick-fixes), one action each. A fix that can't be made here is shown disabled,
 * with its reason, rather than hidden, so the writer learns why.
 */

import { CodeActionKind } from 'vscode-languageserver/node';
import { quickFixesAt } from '../../../language-service/quick-fixes/quick-fixes.ts';
import { rangeOf, spanOf } from '../../locations.ts';
import type { Provider } from '../provider.ts';

export const quickFixes: Provider = {
  capabilities: { codeActionProvider: { codeActionKinds: [CodeActionKind.QuickFix] } },
  register: (connection, projects) => {
    connection.onCodeAction(({ textDocument, range, context }) => {
      const { workspace, documents } = projects.of(textDocument.uri);
      if (context.only !== undefined && !context.only.includes(CodeActionKind.QuickFix)) {
        return [];
      }
      const module = documents.moduleOf(textDocument.uri);
      const { program } = workspace;
      const source = program.modules.get(module)?.tree.source;
      if (source === undefined) {
        return [];
      }
      return quickFixesAt(program, module, spanOf(source, range)).map((fix) => ({
        title: fix.title,
        kind: CodeActionKind.QuickFix,
        ...(fix.kind === 'edits'
          ? {
              edit: {
                changes: {
                  [textDocument.uri]: fix.edits.map(({ span, text }) => ({
                    range: rangeOf(source, span),
                    newText: text,
                  })),
                },
              },
            }
          : { disabled: { reason: fix.reason } }),
      }));
    });
  },
};
