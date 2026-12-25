/**
 * Going to the declaration a name denotes (editor/language-service/navigation/declarations.ts), or of
 * the function an operator calls (navigation/operators.ts).
 *
 * Each answer is a link where the client takes one: it lands on the declaring name, and its target
 * spans the whole declaration (reading/declaring-node.ts), which an editor previews, as VS Code
 * does on a hover with Cmd held, so the preview shows a function's body and a struct's fields.
 */

import type { LocationLink } from 'vscode-languageserver/node';
import type { ModuleId } from '../../../../compiler/program/module-ids.ts';
import { programModule } from '../../../../compiler/program/modules.ts';
import type { Program } from '../../../../compiler/program/program.ts';
import { spanIn } from '../../../../compiler/syntax/tree/positions.ts';
import { extentIn } from '../../../../compiler/syntax/tree/traversal.ts';
import type { Span } from '../../../../foundation/text/span.ts';
import {
  type NamePlace,
  nameAt,
  spanOfUse,
} from '../../../language-service/navigation/declarations.ts';
import { operatorAt } from '../../../language-service/navigation/operators.ts';
import { declaringNodeOf } from '../../../language-service/reading/declaring-node.ts';
import { documentOffset, locationOf, rangeOf } from '../../locations.ts';
import type { Provider } from '../provider.ts';

export const definition: Provider = {
  capabilities: { definitionProvider: true },
  register: (connection, projects, client) => {
    const linking = client.textDocument?.definition?.linkSupport === true;
    connection.onDefinition((params) => {
      const project = projects.of(params.textDocument.uri);
      const { workspace, documents } = project;
      const at = documentOffset(project, params);
      const { program } = workspace;
      const found = at && definedAt(program, at.module, at.offset);
      if (at === undefined || found === undefined) {
        return;
      }
      const { declarations } = found;
      if (!linking) {
        return declarations.map((declared) =>
          locationOf(documents, program, declared.module, declared.name.span),
        );
      }
      const origin = programModule(program, at.module).tree;
      const originSelectionRange = rangeOf(origin.source, found.span);
      return declarations.map((declared): LocationLink => {
        const { tree } = programModule(program, declared.module);
        return {
          originSelectionRange,
          targetUri: documents.uriOf(declared.module),
          targetRange: rangeOf(tree.source, extentIn(tree, declaringNodeOf(tree, declared.name))),
          targetSelectionRange: rangeOf(tree.source, spanIn(tree, declared.name.span)),
        };
      });
    });
  },
};

/** The name or the operator at `offset` of `module`, and the names declaring what it means. */
function definedAt(
  program: Program,
  module: ModuleId,
  offset: number,
): { readonly span: Span; readonly declarations: readonly NamePlace[] } | undefined {
  const named = nameAt(program, module, offset);
  return named === undefined
    ? operatorAt(program, module, offset)
    : {
        span: spanOfUse(program, { module, name: named.name }),
        declarations: named.declarations.map(({ at }) => at),
      };
}
