/**
 * The help a schema declares is what an editor shows: hovering a component's constructor in an
 * app's ista shows its whole help, props typed and defaulted; hovering an enum's variant there, or
 * a struct field where it is declared, shows its line. Each project is loaded as `ista check`
 * loads it, through the uikit's index as an app imports it.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hoverAt } from '../../../../../src/editor/language-service/hover/index.ts';
import { projectProgram } from '../../../../../src/editor/lsp/diagnostics.test-kit.ts';
import { moduleIdIn } from '../../../../../src/project/file-loader.test-kit.ts';
import { button, buttonVariant } from '../../actions/button/button.schema.ts';
import { istaNames } from '../ista-types.ts';

const hostedApp = join(import.meta.dirname, '../../..');

/** What hovering the first `marker` in `file` of the project at `root` documents, `at` chars in. */
function hoverDoc(root: string, file: string, marker: string, at = 0) {
  const path = join(root, file);
  const offset = readFileSync(path, 'utf8').indexOf(marker);
  if (offset === -1) {
    throw new Error(`no ${marker} in ${file}`);
  }
  return hoverAt(projectProgram(root), moduleIdIn(path, root), offset + at)?.doc;
}

describe("a uikit schema's help, hovered", () => {
  const kitchen = join(hostedApp, 'ista/kitchen');

  it("shows a constructor's whole help in an app, Use before Behaves, each prop with its default", () => {
    const doc = hoverDoc(kitchen, 'actions.ista', 'button("Primary"');
    expect(doc?.replaceAll('\n', ' ')).toContain(button.doc.shows);
    expect(doc?.indexOf('**Use:**')).toBeLessThan(doc?.indexOf('**Behaves:**') ?? -1);
    expect(doc).toContain('- `variant = ButtonVariant.Secondary` — How much it stands out');
    expect(doc).toContain('- `label` — ');
  });

  it("shows an enum variant's line in an app", () => {
    const marker = 'ButtonVariant.Primary';
    const doc = hoverDoc(kitchen, 'actions.ista', marker, marker.length - 1);
    const named = istaNames.get(buttonVariant);
    const line = named?.kind === 'enum' ? named.doc.members.Primary : undefined;
    expect(line).toBeDefined();
    expect(doc?.replaceAll('\n', ' ')).toBe(line);
  });

  it("shows a struct field's prop line where it is declared", () => {
    const doc = hoverDoc(join(hostedApp, 'uikit'), 'actions/button/button.ista', '  label:', 2);
    expect(doc).toBe(button.doc.props.label);
  });
});
