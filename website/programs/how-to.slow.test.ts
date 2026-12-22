/**
 * What a how-to says its code does, run: the page's own example, as a reader copies it, under a test
 * that asks for the outcome the prose promises. The site's build only compiles these examples.
 */

import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { examplesOf } from 'istalang/documentation';
import { describe, expect, it, onTestFinished } from 'vitest';
import { longTestTimeout } from '../../test/timeouts.ts';

const ista = fileURLToPath(new URL('../../dist/cli/main.js', import.meta.url));

/** The example of the how-to `page` that declares `name`. */
function exampleOf(page: string, name: string): string {
  const path = new URL(`../src/content/docs/how-to/${page}.md`, import.meta.url);
  const found = examplesOf(readFileSync(path, 'utf8')).find(({ code }) => code.includes(name));
  if (found === undefined) {
    throw new Error(`how-to/${page} has no example with '${name}'.`);
  }
  return found.code;
}

/** `ista test` over a package of `files`, beside the shop's manifest; its report, pass or fail. */
async function tested(files: Readonly<Record<string, string>>): Promise<string> {
  const directory = mkdtempSync(join(tmpdir(), 'istalang-how-to-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  cpSync(join(import.meta.dirname, 'shop/package.ista'), join(directory, 'package.ista'));
  for (const [file, text] of Object.entries(files)) {
    writeFileSync(join(directory, file), text);
  }
  const ran = promisify(execFile)(process.execPath, [ista, 'test'], { cwd: directory });
  const { stdout, stderr } = await ran.catch((error: { stdout: string; stderr: string }) => error);
  return stdout + stderr;
}

describe('how-to/deliver-events', () => {
  it('paymentsSeen() answers 1 after one payment', { timeout: longTestTimeout }, async () => {
    const shop = readFileSync(join(import.meta.dirname, 'shop/orders.ista'), 'utf8');
    const report = await tested({
      'orders.ista': `${shop}\n${exampleOf('deliver-events', 'paymentsSeen')}\n`,
      'paid.test.ista': `from '/std/testing' import *
from '/std/runtime' import * as runtime
from './orders' import *

@Suite{"payments seen"}
ista fn seen() -> Array<Test>: [
  test("counts a payment the order has taken", async fn(): {
    const statuses = mock(setStatus, fn(id, status): ())
    const invoices = mock(sendInvoice, fn order: ())
    const order = place(Order{id: "7", item: "lamp", euros: 40})
    paid("p1", 10)
    await runtime.commit()
    assertEq(paymentsSeen(), 1)
  })
]
`,
    });
    expect(report).toContain('1 passed, 0 failed');
  });
});

describe('how-to/schedule', () => {
  it('after a long stop sends only the newest report', {
    timeout: longTestTimeout,
  }, async () => {
    const report = await tested({
      'daily.ista': `from '/std/time' import * as time

extern fn mail(date: String)
ista async fn sendReport(date: String): mail(date)

${exampleOf('schedule', 'fn sevenOn')}
${exampleOf('schedule', 'fn lastMorning')}
`,
      'daily.test.ista': `from '/std/testing' import *
from '/std/time' import * as time
from './daily' import *

@Suite{"daily"}
ista fn dailies() -> Array<Test>: [
  test("asleep from 1 March noon to 4 March noon", async fn(): {
    const start = time.Time.of(
      time.DateTime{year: 2026, month: 3, day: 1, hour: 12}
      time.utc()
    )
    const clock = FakeClock{start}
    const now = mock(time.now, clock.now)
    const at = mock(time.at, clock.at)
    const sent = mock(sendReport, async fn(date): ())
    const zone = time.utc()
    const loop = spawn everyMorningOnce(zone)
    await loop.idle()
    clock.advance(3d)
    await loop.idle()
    assertEq(sent.calls(), [("2026-03-04T07:00:00",)])
  })
]
`,
    });
    expect(report).toContain('1 passed, 0 failed');
  });
});
