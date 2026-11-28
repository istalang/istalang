/** Where a document folds (editor/language-service/outline/folding.ts), as LSP's folding ranges. */

import { foldingRangesOf } from '../../../language-service/outline/folding.ts';
import type { Provider } from '../provider.ts';

export const foldingRanges: Provider = {
  capabilities: { foldingRangeProvider: true },
  register: (connection, projects) => {
    connection.onFoldingRanges(({ textDocument }) => {
      const { workspace, documents } = projects.of(textDocument.uri);
      const tree = workspace.treeOf(documents.moduleOf(textDocument.uri));
      return (
        tree && foldingRangesOf(tree).map(({ start, end }) => ({ startLine: start, endLine: end }))
      );
    });
  },
};
