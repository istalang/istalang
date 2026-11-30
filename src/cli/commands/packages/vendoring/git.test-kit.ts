/**
 * Git repositories on disk for the package manager's tests: each a fresh temporary repository,
 * removed with the test's projects, reached by a `file://` URL as any remote is.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tempProject } from '../../../../project/project.test-kit.ts';

/** A repository a test commits to and tags. */
export interface TestRepository {
  readonly url: string;
  /** Commits `files` on top of what is there (`undefined` deletes one); the commit's name. */
  readonly commit: (files: Readonly<Record<string, string | undefined>>) => string;
  readonly tag: (name: string) => void;
  /** Runs `git` in the repository, for what a test sets up by hand (a symbolic link). */
  readonly git: (...args: string[]) => string;
}

/**
 * Who commits, given to each call so no setting of the machine's is read or changed, and no
 * automatic maintenance after each commit, which a repository living for one test never needs.
 */
const settings = [
  '-c',
  'user.name=test',
  '-c',
  'user.email=test@example.com',
  '-c',
  'maintenance.auto=false',
];

/** A repository on branch `main` whose first commit holds `files`. */
export function testRepository(files: Readonly<Record<string, string>>): TestRepository {
  const directory = tempProject({});
  const git = (...args: string[]) =>
    execFileSync('git', [...settings, '-C', directory, ...args], { encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  const repository: TestRepository = {
    url: pathToFileURL(directory).href,
    commit: (changes) => {
      for (const [path, text] of Object.entries(changes)) {
        if (text === undefined) {
          git('rm', '-q', path);
        } else {
          mkdirSync(dirname(join(directory, path)), { recursive: true });
          writeFileSync(join(directory, path), text);
          git('add', path);
        }
      }
      git('commit', '-q', '-m', 'change');
      return git('rev-parse', 'HEAD');
    },
    tag: (name) => {
      git('tag', name);
    },
    git,
  };
  repository.commit(files);
  return repository;
}
