/**
 * The package manager end to end (proposal 18, End): the built `ista` executable on a two-package
 * project whose deep dependency lives at two versions, from `init` through `add`, `run`, `check`,
 * `verify` and `update`, where `update` shares the copies and prints the rename it causes. Only the
 * built executable proves what a user gets: its trust boundary refuses `file://` for a repository
 * only a dependency names, so the dependency's repository is reached the way a user's is, over the
 * `ssh` transport, which here is a script running `git-upload-pack` on the local repository.
 *
 * Each step names itself when it fails, with the command's whole output, so a later phase that
 * breaks one link of the chain (the lock, the vendor folder, the sharing, the identity of a copy)
 * shows which.
 */

import { execFileSync } from 'node:child_process';
import { chmodSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { istaProcessWith, type Run } from '../../../../test/built-modules.test-kit.ts';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { tempProject } from '../../../project/project.test-kit.ts';
import { testRepository } from './vendoring/git.test-kit.ts';

/** A manifest of `name` at `version`, with link lines (already indented) after its fields. */
function manifest(name: string, version: string, ...links: string[]): string {
  return [
    "from '/std/package' import Package, Source",
    'const package = Package:',
    `  name: "github.com/owner/${name}"`,
    `  version: "${version}"`,
    '  ista: "*"',
    '  license: "MIT"',
    ...(links.length === 0 ? [] : ['  links:', ...links.map((link) => `    ${link}`)]),
    '',
  ].join('\n');
}

/** A module answering which version of `forms` it is. */
const formsModule = (version: string) => `fn label() -> String: "forms-${version}"\n`;

/** What `ssh` is, for git: runs the command it is given (always its last argument) right here. */
const fakeSsh = '#!/bin/sh\nfor last; do :; done\nexec sh -c "$last"\n';

/** Git's variable naming the program it runs for `ssh`. */
const sshVariable = 'GIT_SSH_COMMAND';
const licenseFile = 'LICENSE';
const licenseField = /license: "[^"]*"/u;
const hashSuffix = /-[0-9a-f]{8}$/u;

const lockOf = (root: string) => readFileSync(join(root, 'package-lock.ista'), 'utf8');

/** The package folders under `root`'s vendor/, as `host/owner/name@version-hash8`. */
function vendored(root: string): readonly string[] {
  return readdirSync(join(root, 'vendor'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.includes('@'))
    .map((entry) => join(entry.parentPath, entry.name).slice(join(root, 'vendor').length + 1))
    .sort();
}

describe('a package with a dependency whose own dependency has two versions', () => {
  it(
    'inits, adds, runs, verifies and updates, the update printing the rename it makes',
    () => {
      // The repositories. forms: 1.2.0 on branch `stable`, 1.4.0 tagged on `main`.
      const forms = testRepository({
        'package.ista': manifest('forms', '1.2.0'),
        [licenseFile]: 'MIT\n',
        'form.ista': formsModule('1.2'),
      });
      forms.git('branch', 'stable');
      forms.commit({ 'package.ista': manifest('forms', '1.4.0'), 'form.ista': formsModule('1.4') });
      forms.tag('v1.4.0');
      // router depends on forms 1.4.0, by a URL only a dependency names.
      const formsOverSsh = `ssh://git@local${new URL(forms.url).pathname}`;
      const router = testRepository({
        'package.ista': manifest(
          'router',
          '2.0.0',
          `"/lib/forms": Source.Git(url: "${formsOverSsh}", ref: "v1.4.0")`,
        ),
        [licenseFile]: 'MIT\n',
        'router.ista': [
          "from '/lib/forms/form' import label",
          'fn describe() -> String: "router+" + label()',
          '',
        ].join('\n'),
      });
      router.tag('v2.0.0');

      const sshDirectory = tempProject({ 'ssh.sh': fakeSsh });
      chmodSync(join(sshDirectory, 'ssh.sh'), 0o755);
      const env = { [sshVariable]: join(sshDirectory, 'ssh.sh') };
      const root = tempProject({});
      const main = [
        "from '/lib/forms/form' import label",
        "from '/lib/router/router' import describe",
        'live async fn main() -> String: label() + " | " + describe()',
        '',
      ].join('\n');

      /** Runs `ista` in the project; the run, and the step's name in any failure. */
      function step(name: string, ...args: string[]): Run & { readonly name: string } {
        const run = istaProcessWith(env, root, ...args);
        return { ...run, name: `${name}: ista ${args.join(' ')}\n${run.out}${run.err}` };
      }
      const succeeds = (run: Run & { readonly name: string }) => {
        expect(run.code, run.name).toBe(0);
      };

      // init
      execFileSync('git', ['init', '--quiet'], { cwd: root });
      execFileSync('git', ['remote', 'add', 'origin', 'git@github.com:acme/app.git'], {
        cwd: root,
      });
      succeeds(step('init', 'init'));
      const written = readFileSync(join(root, 'package.ista'), 'utf8');
      expect(written).toContain('name: "github.com/acme/app"');
      writeFileSync(join(root, 'package.ista'), written.replace(licenseField, 'license: "MIT"'));
      succeeds(step('a fresh package checks', 'check'));

      // add: the root's own forms (1.2.0), then router, whose forms (1.4.0) is a deep copy
      const addForms = step('add forms', 'add', '/lib/forms', `${forms.url}#stable`);
      succeeds(addForms);
      expect(addForms.err, addForms.name).not.toContain('is shared as');
      const addRouter = step('add router', 'add', '/lib/router', `${router.url}#v2.0.0`);
      succeeds(addRouter);
      expect(addRouter.err, addRouter.name).not.toContain('is shared as');
      expect(vendored(root).map((folder) => folder.replace(hashSuffix, ''))).toEqual([
        'github.com/owner/forms@1.2.0',
        'github.com/owner/forms@1.4.0',
        'github.com/owner/router@2.0.0',
      ]);
      expect(lockOf(root)).toContain('"/lib/router:/lib/forms"');
      writeFileSync(join(root, 'main.ista'), main);
      succeeds(step('check with dependencies', 'check'));

      // run: two copies of forms, each answering as its own version
      const first = step('run', 'run');
      succeeds(first);
      expect(first.out, first.name).toBe('"forms-1.2 | router+forms-1.4"\n');

      // verify: clean, then a one-byte edit in a vendored file
      const verified = step('verify', 'verify');
      succeeds(verified);
      expect(verified.out, verified.name).toBe('Verified 3 vendored packages.\n');
      const edited = join(
        root,
        'vendor',
        vendored(root).find((folder) => folder.includes('forms@1.4.0')) ?? '',
        'form.ista',
      );
      const original = readFileSync(edited, 'utf8');
      writeFileSync(edited, original.replace('1.4', '1.5'));
      const tampered = step('verify after an edit', 'verify');
      expect(tampered.code, tampered.name).toBe(1);
      expect(tampered.err, tampered.name).toContain('forms@1.4.0');
      writeFileSync(edited, original);
      succeeds(step('verify once restored', 'verify'));

      // update: the branch moves to 1.7.0, which the deep 1.4.0 can now share
      forms.git('checkout', '--quiet', 'stable');
      forms.commit({ 'package.ista': manifest('forms', '1.7.0'), 'form.ista': formsModule('1.7') });
      const unmoved = step('vendor keeps the pinned commit', 'vendor');
      succeeds(unmoved);
      expect(step('run before update', 'run').out).toBe('"forms-1.2 | router+forms-1.4"\n');
      const updated = step('update', 'update', '/lib/forms');
      succeeds(updated);
      expect(updated.err, updated.name).toContain('/lib/router:/lib/forms is shared as /lib/forms');
      expect(readFileSync(join(root, 'package.ista'), 'utf8')).toContain(
        '"/lib/router:/lib/forms": Symlink(path: "/lib/forms")',
      );
      expect(vendored(root).map((folder) => folder.replace(hashSuffix, ''))).toEqual([
        'github.com/owner/forms@1.7.0',
        'github.com/owner/router@2.0.0',
      ]);
      succeeds(step('verify after update', 'verify'));
      succeeds(step('check after update', 'check'));
      const second = step('run after update', 'run');
      succeeds(second);
      expect(second.out, second.name).toBe('"forms-1.7 | router+forms-1.7"\n');
    },
    longTestTimeout,
  );
});
