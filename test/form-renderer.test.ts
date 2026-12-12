/**
 * FormBuilder's React renderer, end to end without a browser: each sample form is built as the app
 * builds it (`npm run build:forms`), served as the app serves it (its `*.app.ts` sample, the
 * renderer's `serveForm`), and driven by the events a user's edits send, found in the tree by label.
 * The trees it shows are drawn by the renderer's node component, to markup.
 *
 * - The user's journey is the acceptance of the renderer: an invalid submit shows errors, every
 *   edit shows a new tree, and a valid submit ends the run with the value `order-demo` serves.
 * - Fields are found by label, never by node key, so a form's regenerated keys don't break the test;
 *   the demos' hosts (examples.test.ts) keep the key-level contract.
 */

import { spawnSync } from 'node:child_process';
// biome-ignore lint/correctness/noUndeclaredDependencies: React is FormBuilder's workspace dependency.
import { type ComponentType, createElement } from 'react';
// biome-ignore lint/correctness/noUndeclaredDependencies: React is FormBuilder's workspace dependency.
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { formBuilder } from './form-builder.ts';
import { slowTestTimeout } from './timeouts.ts';

const renderer = `${formBuilder}form-builder/renderer/`;

const { serveForm } = (await import(
  `${renderer}form-session.ts`
)) as typeof import('../examples/FormBuilder/form-builder/renderer/form-session.ts');
// The renderer's `.tsx` is imported untyped: the package's own tsconfig checks it (examples.test.ts).
const { NodeView: nodeView } = (await import(`${renderer}node-view.tsx`)) as {
  // biome-ignore lint/style/useNamingConvention: the module's export.
  NodeView: ComponentType<{ node: FormNode; send: () => void }>;
};
const { startOf } = (await import(
  `${formBuilder}src/sample.ts`
)) as typeof import('../examples/FormBuilder/src/sample.ts');

type FormSession = ReturnType<typeof serveForm>;
type FormState = ReturnType<FormSession['state']>;
type FormNode = Extract<FormState, { kind: 'serving' }>['tree'];
type FormEvent = Parameters<FormSession['send']>[0];
type Field = Extract<FormNode, { _type: 'Field' }>;
type Repeat = Extract<FormNode, { _type: 'Repeat' }>;
type Variant = Extract<FormNode, { _type: 'Variant' }>;

/** The sample forms built as the app's `npm run build:forms` builds them, once for the file. */
beforeAll(() => {
  // npm puts the workspace's dependencies' executables, `ista` among them, on the script's PATH.
  const run = spawnSync('npm', ['run', 'build:forms'], { cwd: formBuilder, encoding: 'utf8' });
  if (run.status !== 0) {
    throw new Error(`npm run build:forms ended ${run.status}: ${run.stderr}`);
  }
}, slowTestTimeout);

/** The sample form `name`, started as the app starts it. */
async function served(name: string) {
  const { sample } = (await import(`${formBuilder}src/forms/${name}/${name}.app.ts`)) as {
    sample: Parameters<typeof startOf>[0];
  };
  return drive(serveForm(sample.program, startOf(sample)));
}

/** An Int crosses to the host as a bigint. */
function numbered(_: string, value: unknown): unknown {
  return typeof value === 'bigint' ? Number(value) : value;
}

/** What a valid submit gave, as JSON (the app may give it as JSON text already). */
function submitted(state: FormState): unknown {
  if (state.kind !== 'submitted') {
    throw new Error(`the form is ${JSON.stringify(state, numbered)}`);
  }
  const { value } = state;
  return JSON.parse(typeof value === 'string' ? value : JSON.stringify(value, numbered));
}

/** How long the form may show nothing for a user's edit to be taken as done. */
const quiet = 100;

/**
 * A session driven by a user: each `send` returns what the form shows once its edit has settled,
 * which may take several trees (a form shows each time its state changes).
 */
function drive(session: FormSession) {
  const settled = (what: string): Promise<FormState> =>
    new Promise((resolve, reject) => {
      let timer = setTimeout(() => {
        stop();
        reject(new Error(`the form showed nothing after ${what}`));
      }, 5000);
      const stop = session.subscribe(() => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          stop();
          resolve(session.state());
        }, quiet);
      });
    });
  return {
    session,
    /** The first tree shown. */
    async started(): Promise<FormNode> {
      const state = session.state();
      return treeOf(state.kind === 'starting' ? await settled('start') : state);
    },
    /** What the form shows after `event`. */
    send(event: FormEvent): Promise<FormState> {
      const after = settled(JSON.stringify(event));
      session.send(event);
      return after;
    },
    /** The tree the form shows now. */
    tree: () => treeOf(session.state()),
  };
}

/** Every node of `tree`, a node before the nodes under it. */
function nodes(tree: FormNode): FormNode[] {
  switch (tree._type) {
    case 'Layout':
      return [tree, ...tree.children.flatMap(nodes)];
    case 'Repeat':
      return [tree, ...tree.rows.flatMap((row) => nodes(row.node))];
    case 'Variant':
      return [tree, ...(tree.body === null ? [] : nodes(tree.body))];
    default:
      return [tree];
  }
}

function treeOf(state: FormState): FormNode {
  if (state.kind !== 'serving') {
    throw new Error(`the form is ${JSON.stringify(state, numbered)}`);
  }
  return state.tree;
}

/** The first node of `tree` labelled `label`. */
function labelled(tree: FormNode, label: string): FormNode {
  const found = nodes(tree).find((node) => 'label' in node && node.label === label);
  if (found === undefined) {
    throw new Error(`the tree has no node labelled ${label}`);
  }
  return found;
}

const text = (value: unknown) => JSON.stringify(value);

const errorsOf = (tree: FormNode) => nodes(tree).flatMap((node) => node.errors);

/** What drawing `tree` gives, as markup. */
const drawn = (tree: FormNode) =>
  renderToStaticMarkup(createElement(nodeView, { node: tree, send: () => undefined }));

describe('the order form, served to a React renderer', { timeout: slowTestTimeout }, () => {
  it('shows errors on an invalid submit, and ends at a valid one with the value order-demo serves', async () => {
    const form = await served('order');
    const first = await form.started();
    expect(errorsOf(first)).toEqual([]);
    expect(drawn(first)).toContain('Country');

    const invalid = treeOf(await form.send({ _type: 'Submit' }));
    expect(errorsOf(invalid)).toEqual(expect.arrayContaining(['Required', 'Minimum items is 1']));
    expect(drawn(invalid)).toContain('Minimum items is 1');

    const country = labelled(invalid, 'Country') as Field;
    expect(country.options.map((option) => option.label)).toEqual(['Germany', 'Netherlands']);
    await form.send({ _type: 'Set', key: country.key, value: text('de') });
    const city = labelled(form.tree(), 'City') as Field;
    await form.send({ _type: 'Set', key: city.key, value: text('ber') });

    const items = labelled(form.tree(), 'Items');
    await form.send({ _type: 'AddRow', key: items.key });
    const [sku, qty] = (labelled(form.tree(), 'Items') as Repeat).rows.flatMap((row) =>
      nodes(row.node).filter((node) => node._type === 'Field'),
    );
    expect([sku?.key, qty?.key]).not.toContain(undefined);
    await form.send({ _type: 'Set', key: sku?.key ?? '', value: text('sku-1') });
    await form.send({ _type: 'Set', key: qty?.key ?? '', value: '2' });
    expect(labelled(form.tree(), 'Total quantity')).toMatchObject({ value: '2' });

    const payment = labelled(form.tree(), 'Payment') as Variant;
    const card = payment.cases.find((each) => each.label === 'Credit card');
    await form.send({ _type: 'Set', key: payment.key, value: text(card?.value) });
    const last4 = labelled(form.tree(), 'Last 4 digits');
    // Once submitted, a form ends at the edit that makes it valid (forms/form.ista).
    const end = await form.send({ _type: 'Set', key: last4.key, value: text('1234') });
    expect(submitted(end)).toEqual({
      city: 'ber',
      country: 'de',
      items: [{ qty: 2, sku: 'sku-1' }],
      note: null,
      payment: { tag: 'card', value: { card: { last4: '1234' }, wire: null } },
    });
  });
});

describe('the supplier form, served to a React renderer', { timeout: slowTestTimeout }, () => {
  it('draws every node it shows, its dynamic mount as the placeholder', async () => {
    const form = await served('supplier');
    const first = await form.started();
    expect(drawn(first)).toContain('Legal details');

    const extra = labelled(first, 'Additional questionnaire') as Field;
    await form.send({ _type: 'Set', key: extra.key, value: extra.options[0]?.value ?? '' });
    const mount = labelled(form.tree(), 'Questionnaire');
    expect(mount._type).toBe('Mount');
    expect(drawn(mount)).toContain('not supported');
  });

  // Plan § P2: "reaches a valid submit, with its Mount drawn as the placeholder": the renderer
  // can't run a mounted form, so its data is typed as JSON (design § Renderer), which a Set on the
  // mount's key carries, as the textarea of the mount's view sends it.
  it("takes the dynamic mount's data as JSON, which clears its required error", async () => {
    const form = await served('supplier');
    const extra = labelled(await form.started(), 'Additional questionnaire') as Field;
    await form.send({ _type: 'Set', key: extra.key, value: extra.options[0]?.value ?? '' });
    await form.send({ _type: 'Submit' });
    const mount = labelled(form.tree(), 'Questionnaire');
    expect(mount.errors).toEqual(['Required']);
    expect(drawn(mount)).toContain('<textarea');

    await form.send({ _type: 'Set', key: mount.key, value: text({ answer: 'yes' }) });
    expect(labelled(form.tree(), 'Questionnaire').errors).toEqual([]);
    expect(labelled(form.tree(), 'Additional questionnaire').errors).toEqual([]);
  });
});
