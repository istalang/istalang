/**
 * What a model is taught before it is asked: a setup's text, and the references it may ask for.
 *
 * `guide` is read from a pinned commit, the last to hold `docs/guide.md` as it was measured, so the
 * comparison stands once the file is gone. The skill is read as it is now.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { env } from 'node:process';
import { benchRoot, type Files } from './tasks.ts';

export interface Setup {
  /** Istalang as taught; empty for none. */
  readonly text: string;
  /** What `READ` gives, by the name a model asks for. */
  readonly references: Files;
}

// biome-ignore lint/security/noSecrets: a commit's hash.
const guideCommit = 'f3d4b37d80d912e17a1d5db875e844c5a5cf5a0e';
/** The skill measured: the one we ship, or a draft of it in the folder `SKILL_BENCH_SKILL` names. */
// biome-ignore lint/style/noProcessEnv: a run by hand names its draft, and nothing else is configured.
const skill = env.SKILL_BENCH_SKILL ?? join(benchRoot, '../../skills/istalang');
const noReferences: Files = new Map();

const setups = {
  none: () => ({ text: '', references: noReferences }),
  guide: () => ({
    text: execFileSync('git', ['show', `${guideCommit}:docs/guide.md`], {
      cwd: benchRoot,
      encoding: 'utf8',
    }),
    references: noReferences,
  }),
  root: () => ({ text: skillRoot(), references: noReferences }),
  skill: () => ({
    text: skillRoot(),
    references: new Map(
      globSync('references/*.md', { cwd: skill })
        .toSorted()
        .map((path) => [path, readFileSync(join(skill, path), 'utf8')]),
    ),
  }),
} satisfies Record<string, () => Setup>;

export type SetupName = keyof typeof setups;

export const setupNames = Object.keys(setups) as readonly SetupName[];

export function setupNamed(name: SetupName): Setup {
  return setups[name]();
}

function skillRoot(): string {
  const root = join(skill, 'SKILL.md');
  if (!existsSync(root)) {
    throw new Error(`The setups 'root' and 'skill' need ${root}, which doesn't exist.`);
  }
  return readFileSync(root, 'utf8');
}
