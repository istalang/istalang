import type { Dictionary } from '../../definition/tables/dictionaries.ts';
import type { CodeFunction, FunctionDefinition } from '../../definition/tables/functions.ts';
import type { RunType } from '../../definition/tables/types.ts';
import type { Value } from '../../definition/values/values.ts';
import type { EntryHolders } from './holders.ts';

/** What emitting one entry's instructions reads. */
export interface EntryScope extends EntryHolders {
  readonly index: number;
  readonly entry: CodeFunction;
  readonly types: readonly RunType[];
  readonly functions: readonly FunctionDefinition[];
  readonly constants: readonly Value[];
  readonly dictionaries: readonly Dictionary[];
  /** Whether a shared struct's cell states its type, as an instance's snapshot persists it. */
  readonly typesCells: boolean;
  /** Whether the entry runs on its frame record, saving its registers where it parks. */
  readonly onFrames: boolean;
}
