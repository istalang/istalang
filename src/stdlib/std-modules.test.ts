/**
 * The modules the toolchain ships check clean: a compile checks them only as far as a program uses
 * them (compiler/compile.ts `diagnose`), so this is where a mistake in one nothing uses would show.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../test/timeouts.ts';
import { stdNameOf } from '../compiler/program/module-ids.ts';
import { everyStdModule } from './std-modules.test-kit.ts';
import { stdModules } from './std-modules.ts';

describe('std modules', () => {
  it('all load into a program importing each', () => {
    const loaded = everyStdModule().modules.map(([id]) => stdNameOf(id));
    expect(new Set(loaded)).toEqual(new Set(stdModules.map((module) => module.name)));
  });

  it('check without a diagnostic', { timeout: longTestTimeout }, () => {
    const { checker, modules } = everyStdModule();
    for (const [id, module] of modules) {
      const diagnostics = [...module.tree.diagnostics, ...checker.diagnosticsOf(id)];
      expect(
        diagnostics.map(({ code, message }) => `${code} ${message}`),
        id,
      ).toEqual([]);
    }
  });
});
