/**
 * Answers `ista/source` (client-protocol.ts) from the std sources the toolchain ships. Any URI
 * other than a std module's has no source here (null).
 */

import { stdSourceOf } from '../../../stdlib/stdlib-loader.ts';
import { stdSourceRequest } from '../client-protocol.ts';
import type { Provider } from './provider.ts';

export const stdSource: Provider = {
  capabilities: {},
  register: (connection, { documents }) => {
    connection.onRequest(
      stdSourceRequest,
      ({ uri }) => stdSourceOf(documents.moduleOf(uri)) ?? null,
    );
  },
};
