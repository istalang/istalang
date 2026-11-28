/**
 * Link edits against the manifests `ista init` and `ista add` write and a hand-written one: each
 * edit keeps every other line, and the edited text formats and reads back with the links asked for.
 */

import { describe, expect, it } from 'vitest';
import { parse, scan } from '../../compiler/parser/parse.ts';
import { formatText } from '../../formatter/format.ts';
import { type LinkKey, linkKeyOf } from '../../foundation/language/names/package-paths.ts';
import { applyEdits } from '../../foundation/text/edits.ts';
import { createSourceText } from '../../foundation/text/source-text.ts';
import type { Source } from '../manifest.ts';
import { type LinkChange, linkEdits } from './manifest-edits.ts';

function key(text: string): LinkKey {
  const reading = linkKeyOf(text);
  if (reading.kind !== 'key') {
    throw new Error(text);
  }
  return reading.key;
}

const forms: Source = { kind: 'git', url: 'github.com/owner/forms', ref: 'v1.4.2', dir: '' };

function edited(text: string, change: Partial<LinkChange>): string {
  const source = createSourceText('package.ista', text);
  const tree = parse(source, scan(source));
  const result = linkEdits(tree, { remove: new Set(), add: new Map(), ...change });
  if (result.kind !== 'edits') {
    throw new Error(result.reason);
  }
  return formatText(applyEdits(text, result.edits)) ?? 'unparsable';
}

const header = `import Package from '/std/package'

# The app.
const package = Package:
    name: "github.com/acme/app"
    version: "0.1.0"
    ista: "^0.1"
    license: "MIT"
`;

describe('link edits', () => {
  it('add a links field to a manifest without one, keeping its comment', () => {
    const text = edited(header, { add: new Map([[key('/lib/forms'), forms]]) });
    expect(text).toContain('# The app.');
    expect(text).toContain(
      '  links:\n    "/lib/forms": Git(url: "github.com/owner/forms", ref: "v1.4.2")',
    );
  });

  it('remove one entry and append another, the rest untouched', () => {
    const manifest = `${header}    links:
        "/lib/forms": Git(url: "github.com/owner/forms", ref: "main")  # forms
        "/lib/router": Git(url: "github.com/owner/router", ref: "v2")
`;
    const text = edited(manifest, {
      remove: new Set([key('/lib/forms')]),
      add: new Map([[key('/lib/router:/lib/forms'), { kind: 'symlink', path: key('/lib/forms') }]]),
    });
    expect(text).not.toContain('ref: "main"');
    expect(text).toContain('"/lib/router": Git(url: "github.com/owner/router", ref: "v2")');
    expect(text).toContain('"/lib/router:/lib/forms": Symlink(path: "/lib/forms")');
  });

  it('fill an empty links map, and empty it again', () => {
    const manifest = `${header}    links: [:]\n`;
    const filled = edited(manifest, { add: new Map([[key('/lib/forms'), forms]]) });
    expect(filled).toContain('"/lib/forms": Git(');
    const emptied = edited(filled, { remove: new Set([key('/lib/forms/')]) });
    expect(emptied).toContain('links: [:]');
  });

  it('replace every entry of a block', () => {
    const manifest = `${header}    links:\n        "/lib/a": Path(dir: "a")\n`;
    const text = edited(manifest, {
      remove: new Set([key('/lib/a')]),
      add: new Map([[key('/lib/b'), { kind: 'path', dir: 'b' }]]),
    });
    expect(text).toContain('"/lib/b": Path(dir: "b")');
    expect(text).not.toContain('"/lib/a"');
  });

  it('leave a manifest written in braces to a hand edit', () => {
    const text = `import Package from '/std/package'\n\nconst package = Package{name: "github.com/a/b", version: "1.0.0", ista: "^0.1", license: "MIT"}\n`;
    const source = createSourceText('package.ista', text);
    const result = linkEdits(parse(source, scan(source)), {
      remove: new Set(),
      add: new Map([[key('/lib/forms'), forms]]),
    });
    expect(result.kind).toBe('byHand');
  });
});
