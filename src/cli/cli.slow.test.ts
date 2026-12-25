/**
 * The `ista` executable as users run it, the build's, across the process boundary: its exit code,
 * and what it loads before a command's action needs it.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { builtCli, istaProcess } from '../../test/built-modules.test-kit.ts';
import { tempProject as project } from '../project/project.test-kit.ts';

/** What checking never loads, in the build, so the CLI imports it only in an action (cli.ts). */
const commandSubsystems =
  /\/dist\/(?:editor\/|runtime\/host\/index\.js|runtime\/testing\/|stdlib\/.*natives\.js)/u;

describe('ista, built', () => {
  it('runs as the built executable, exiting with the code of the command', () => {
    expect(existsSync(builtCli()), 'the test setup builds dist/cli/main.js').toBe(true);
    const run = istaProcess(project({ 'main.ista': 'fn f(: 1\n' }), 'check');
    expect(run.code).toBe(1);
    expect(run.out).toContain('main.ista:1:');
  });

  it('is the `ista` npm scripts run here, not one of a checkout around this one', () => {
    const found = execFileSync('npm', ['exec', '--call', 'command -v ista'], {
      cwd: new URL('../../', import.meta.url),
      encoding: 'utf8',
    });
    expect(realpathSync(found.trim())).toBe(realpathSync(builtCli()));
  });

  it("loads no language server, runtime or std natives until a command's action needs them", () => {
    const listing = [
      "import { registerHooks } from 'node:module';",
      'const loaded = [];',
      'registerHooks({ load: (url, context, next) => { loaded.push(url); return next(url, context); } });',
      `await import(${JSON.stringify(new URL('cli.js', pathToFileURL(builtCli())).href)});`,
      'process.stdout.write(JSON.stringify(loaded));',
    ].join('\n');
    const loaded: readonly string[] = JSON.parse(
      execFileSync(process.execPath, ['--input-type=module', '--eval', listing], {
        encoding: 'utf8',
      }),
    );
    expect(loaded.filter((url) => commandSubsystems.test(url))).toEqual([]);
  });
});
