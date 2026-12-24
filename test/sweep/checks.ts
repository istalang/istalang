/**
 * Every check the corpus sweep makes of a compiled subject, one row each: adding a check is adding
 * a row, with what it holds of each kind of subject it checks (swept.ts).
 */

import { acceptedLowers } from './checks/accepted-lowers.ts';
import { compileOrder } from './checks/compile-order.ts';
import { copyEveryWrite } from './checks/copy-every-write.ts';
import { crashEveryAwait } from './checks/crash-every-await.ts';
import { exactCatches } from './checks/exact-catches.ts';
import { fingerprints } from './checks/fingerprints.ts';
import { formatting } from './checks/formatting.ts';
import { golden } from './checks/golden.ts';
import { otherBuild } from './checks/other-build.ts';
import { ownership } from './checks/ownership.ts';
import { parkKeys } from './checks/park-keys.ts';
import { plainBuild } from './checks/plain-build.ts';
import { realTimeRun } from './checks/real-time.ts';
import { skippedLetGos } from './checks/skipped-let-gos.ts';
import { structuredControl } from './checks/structured-control.ts';
import type { Check } from './swept.ts';

type CheckKind =
  | 'golden'
  | 'crashEveryAwait'
  | 'copyEveryWrite'
  | 'realTime'
  | 'formatting'
  | 'compileOrder'
  | 'ownership'
  | 'skippedLetGos'
  | 'exactCatches'
  | 'structuredControl'
  | 'plainBuild'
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
  compileOrder,
  ownership,
  skippedLetGos,
  exactCatches,
  structuredControl,
  plainBuild,
  parkKeys,
  fingerprints,
  otherBuild,
  acceptedLowers,
} satisfies Record<CheckKind, Check>;
