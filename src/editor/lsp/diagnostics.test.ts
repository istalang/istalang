/**
 * The diagnostics a language server publishes for an open document, as `ista check` would report
 * them: after each change, after a change to an imported module, a manifest's too, cleared on close,
 * and none once the client shut the server down. Every corpus module's is diagnostics.sweep.ts's.
 */

import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DiagnosticSeverity,
  PublishDiagnosticsNotification,
  ShutdownRequest,
} from 'vscode-languageserver/node';
import { brokenText } from '../../../test/broken.ts';
import { conformanceFiles } from '../../../test/conformance/harness/tree.ts';
import { collectWhile } from '../../../test/garbage.ts';
import { longTestTimeout } from '../../../test/timeouts.ts';
import type { SideProgram, SideProgramRunner } from '../../definition/run/side-programs.ts';
import { tempProject } from '../../project/project.test-kit.ts';
import { testSideRunner } from '../../runtime/host/side-program.test-kit.ts';
import { checked, fileUriOf, projectProgram } from './diagnostics.test-kit.ts';
import { connectedClient } from './server.test-kit.ts';

/** What `ista check` reports in a project's `main.ista`. */
function checkedMain(root: string) {
  return checked(projectProgram(root), join(root, 'main.ista'), root);
}

/**
 * What `ista check` reports of `text` as `root`'s `main.ista`: checked in a project of its own, its
 * related locations in that `main.ista` named as in `root`'s, where the server's document is.
 */
function checkedAs(root: string, text: string) {
  const other = tempProject({ 'main.ista': text });
  const [from, to] = [other, root].map((each) => fileUriOf(join(each, 'main.ista')));
  return checkedMain(other).map((diagnostic) => ({
    ...diagnostic,
    ...(diagnostic.relatedInformation === undefined
      ? {}
      : {
          relatedInformation: diagnostic.relatedInformation.map((information) => ({
            ...information,
            location: {
              ...information.location,
              uri: information.location.uri === from ? to : information.location.uri,
            },
          })),
        }),
  }));
}

describe('the diagnostics an open document gets', () => {
  it("follow each change, as ista check would report the changed file's", {
    timeout: longTestTimeout,
  }, async () => {
    const root = tempProject({ 'main.ista': '' });
    const uri = fileUriOf(join(root, 'main.ista'));
    const client = await connectedClient(root);
    const opened = client.nextDiagnostics(uri);
    await client.open(uri, '');
    await opened;
    await fc.assert(
      fc.asyncProperty(brokenText(conformanceFiles.map(({ text }) => text)), async (text) => {
        const published = client.nextDiagnostics(uri);
        await client.change(uri, text);
        expect(await published).toEqual(checkedAs(root, text));
      }),
      { numRuns: 25 },
    );
  });

  it('follow a change to a module they import', async () => {
    const root = tempProject({
      'lib.ista': 'fn helper() -> Int: 1\n',
      'main.ista': "from '/pkg/lib' import helper\n\nfn main() -> Int: helper()\n",
    });
    const client = await connectedClient(root);
    const main = fileUriOf(join(root, 'main.ista'));
    const lib = fileUriOf(join(root, 'lib.ista'));
    const clean = client.nextDiagnostics(main);
    await client.open(main, "from '/pkg/lib' import helper\n\nfn main() -> Int: helper()\n");
    await client.open(lib, 'fn helper() -> Int: 1\n');
    expect(await clean).toEqual([]);
    const afterRename = client.nextDiagnostics(main);
    await client.change(lib, 'fn renamed() -> Int: 1\n');
    expect((await afterRename).length).toBeGreaterThan(0);
  });

  it("show a constant's call failing, running it again only when what it runs changed", async () => {
    const ran: SideProgram[] = [];
    const counting: SideProgramRunner = {
      run: (program) => {
        ran.push(program);
        return testSideRunner.run(program);
      },
    };
    const main = 'fn broken() -> Int: panic("no")\nconst x = broken()\n';
    const root = tempProject({ 'main.ista': main, 'other.ista': 'fn other() -> Int: 1\n' });
    const client = await connectedClient(root, {}, counting);
    const mainUri = fileUriOf(join(root, 'main.ista'));
    const otherUri = fileUriOf(join(root, 'other.ista'));
    const published = client.nextDiagnostics(mainUri);
    await client.open(mainUri, main);
    expect(await published).toEqual([
      expect.objectContaining({
        code: 5970,
        range: { start: { line: 1, character: 10 }, end: { line: 1, character: 18 } },
      }),
    ]);
    const runs = ran.length;
    const otherChecked = client.nextDiagnostics(otherUri);
    await client.open(otherUri, 'fn other() -> Int: 1\n');
    await client.change(otherUri, 'fn other() -> Int: 2\n');
    await otherChecked;
    const republished = client.nextDiagnostics(mainUri);
    await client.change(mainUri, main);
    expect(await republished).toEqual([expect.objectContaining({ code: 5970 })]);
    expect(ran).toHaveLength(runs);
  });

  // Full collections cost as much as the worker's heap holds: the long limit.
  it("keep of its constants' runs only what the last snapshots asked for, however many edits", {
    timeout: longTestTimeout,
  }, async () => {
    const edits = 12;
    let collected = 0;
    const registry = new FinalizationRegistry(() => {
      collected += 1;
    });
    let runs = 0;
    const watching: SideProgramRunner = {
      run: (program) => {
        const ends = testSideRunner.run(program);
        runs += ends.length;
        for (const end of ends) {
          registry.register(end, undefined);
        }
        return ends;
      },
    };
    const text = (n: number) =>
      `fn kept() -> Int: 0\nfn made() -> Int: ${n}\nconst a = kept()\nconst x = made()\n`;
    const root = tempProject({ 'main.ista': text(0) });
    const uri = fileUriOf(join(root, 'main.ista'));
    const client = await connectedClient(root, {}, watching);
    const opened = client.nextDiagnostics(uri);
    await client.open(uri, text(0));
    expect(await opened).toEqual([]);
    for (let n = 1; n <= edits; n += 1) {
      const published = client.nextDiagnostics(uri);
      // biome-ignore lint/performance/noAwaitInLoops: each edit is checked before the next.
      await client.change(uri, text(n));
      expect(await published).toEqual([]);
    }
    // `kept` ran once, taken over by every snapshot; `made` once per text.
    expect(runs).toBe(edits + 2);
    // The last snapshot and the one it took over from hold two texts' runs of `made`, and `kept`'s.
    const held = 3;
    await collectWhile(() => collected < runs - held, 20);
    expect(runs - collected).toBeLessThanOrEqual(held);
  });

  it('give a hint on correct code the hint severity, never a warning (proposal 22, Rule 4)', async () => {
    const text = [
      'type Status = "draft" | "sent"',
      'struct Box<T> { value: T }',
      'fn tag<T: Status | Int>(s: T) -> Box<T>: Box { value: s }',
      'fn main():',
      '  const boxed = tag("draft")',
      '  _ = boxed',
      '',
    ].join('\n');
    const root = tempProject({ 'main.ista': text });
    const uri = fileUriOf(join(root, 'main.ista'));
    const client = await connectedClient(root);
    const published = client.nextDiagnostics(uri);
    await client.open(uri, text);
    expect(await published).toEqual([
      expect.objectContaining({
        code: 5881,
        severity: DiagnosticSeverity.Hint,
        range: { start: { line: 4, character: 20 }, end: { line: 4, character: 27 } },
      }),
    ]);
  });

  it('stop once the client shuts the server down, even for a change just made', async () => {
    const root = tempProject({ 'main.ista': '' });
    const uri = fileUriOf(join(root, 'main.ista'));
    const client = await connectedClient(root);
    const published: unknown[] = [];
    client.connection.onNotification(PublishDiagnosticsNotification.type, (params) => {
      published.push(params);
    });
    await client.open(uri, 'fn main() -> Int: "one"\n');
    await client.connection.sendRequest(ShutdownRequest.type);
    await setTimeout(100);
    expect(published).toEqual([]);
  });

  it('are cleared when it closes, and its file is read from disk again', async () => {
    const root = tempProject({ 'main.ista': 'fn main() -> Int: 1\n' });
    const uri = fileUriOf(join(root, 'main.ista'));
    const client = await connectedClient(root);
    const broken = client.nextDiagnostics(uri);
    await client.open(uri, 'fn main() -> Int: "one"\n');
    expect(await broken).toEqual(
      checkedMain(tempProject({ 'main.ista': 'fn main() -> Int: "one"\n' })),
    );
    const cleared = client.nextDiagnostics(uri);
    await client.close(uri);
    expect(await cleared).toEqual([]);
  });

  it("report a manifest's values its types can't check, as ista check does", async () => {
    const manifest = [
      "from '/std/package' import Package",
      'const package = Package:',
      '  name: "acme"',
      '  version: "one"',
      '  ista: "*"',
      '  license: "MIT"',
      '',
    ].join('\n');
    const root = tempProject({ 'package.ista': manifest, 'main.ista': '' });
    const file = join(root, 'package.ista');
    const uri = fileUriOf(file);
    const client = await connectedClient(root);
    const published = client.nextDiagnostics(uri);
    await client.open(uri, manifest);
    const expected = checked(projectProgram(root), file, root);
    expect(expected.map(({ code }) => code)).toEqual([6002, 6003]);
    expect(await published).toEqual(expected);
  });

  it('report a program entry naming no module on the manifest, until the module is opened', async () => {
    const manifest = [
      "from '/std/package' import Package, Program",
      'const package = Package:',
      '  name: "github.com/acme/tools"',
      '  version: "1.0.0"',
      '  ista: "*"',
      '  license: "MIT"',
      '  programs:',
      '    "reindex": Program{main: "/pkg/tools/reindex"}',
      '',
    ].join('\n');
    const root = tempProject({ 'package.ista': manifest });
    const uri = fileUriOf(join(root, 'package.ista'));
    const client = await connectedClient(root);
    const missing = client.nextDiagnostics(uri);
    await client.open(uri, manifest);
    expect((await missing).map(({ code }) => code)).toEqual([6020]);
    const found = client.nextDiagnostics(uri);
    await client.open(
      fileUriOf(join(root, 'tools', 'reindex.ista')),
      'live async fn main() -> Int: 1\n',
    );
    expect(await found).toEqual([]);
  });
});
