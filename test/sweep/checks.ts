/**
 * Every check the corpus sweep makes of a compiled subject, one row each: adding a check is adding
 * a row, with what it holds of each kind of subject it checks (swept.ts).
 */

import { acceptedLowers } from './checks/accepted-lowers.ts';
import { copyEveryWrite } from './checks/copy-every-write.ts';
import { crashEveryAwait } from './checks/crash-every-await.ts';
import { exactCatches } from './checks/exact-catches.ts';
import { fingerprints } from './checks/fingerprints.ts';
import { folding } from './checks/folding.ts';
import { formatting } from './checks/formatting.ts';
import { golden } from './checks/golden.ts';
import { numbering } from './checks/numbering.ts';
import { optimizing } from './checks/optimizing.ts';
import { otherBuild } from './checks/other-build.ts';
import { ownership } from './checks/ownership.ts';
import { parkKeys } from './checks/park-keys.ts';
import { realTimeRun } from './checks/real-time.ts';
import { skippedLetGos } from './checks/skipped-let-gos.ts';
import { stdReuse } from './checks/std-reuse.ts';
import { structuredControl } from './checks/structured-control.ts';
import type { Check } from './swept.ts';

type CheckKind =
  | 'golden'
  | 'crashEveryAwait'
  | 'copyEveryWrite'
  | 'realTime'
  | 'formatting'
  | 'numbering'
  | 'ownership'
  | 'skippedLetGos'
  | 'exactCatches'
  | 'structuredControl'
  | 'stdReuse'
  | 'folding'
  | 'optimizing'
  | 'parkKeys'
  | 'fingerprints'
  | 'otherBuild'
  | 'acceptedLowers';

export const checks = {
  golden,
  crashEveryAwait,
  copyEveryWrite,
  realTime: realTimeRun,
  formatting,
  numbering,
  ownership,
  skippedLetGos,
  exactCatches,
  structuredControl,
  stdReuse,
  folding,
  optimizing,
  parkKeys,
  fingerprints,
  otherBuild,
  acceptedLowers,
} satisfies Record<CheckKind, Check>;
