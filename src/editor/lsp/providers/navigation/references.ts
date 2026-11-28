/**
 * Finding every name denoting what the name at a position denotes, in any module
 * (editor/language-service/navigation/references.ts); the declaring names only when the client
 * asks.
 */

import { referencesAt } from '../../../language-service/navigation/references.ts';
import { documentOffset, locationOf } from '../../locations.ts';
import type { Provider } from '../provider.ts';

export const references: Provider = {
  capabilities: { referencesProvider: true },
  register: (connection, projects) => {
    connection.onReferences((params) => {
      const project = projects.of(params.textDocument.uri);
      const { workspace, documents } = project;
      const at = documentOffset(project, params);
      const { program } = workspace;
      return (
        at &&
        referencesAt(program, at.module, at.offset)
          .filter(({ declares }) => params.context.includeDeclaration || !declares)
          .map(({ module, name }) => locationOf(documents, program, module, name.span))
      );
    });
  },
};
