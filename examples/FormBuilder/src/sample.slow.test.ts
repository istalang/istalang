/**
 * FormBuilder's React renderer, end to end without a browser: each sample form is built as the
 * app is (`npm run FormBuilder:prepare`), served as the app serves it (its `*.app.ts` sample, the
 * renderer's `serveForm`), and driven by the events a user's edits send, found in the tree by label.
 * The trees it shows are drawn by the renderer's node component, to markup.
 *
 * - The user's journey is the acceptance of the renderer: an invalid submit shows errors, every
 *   edit shows a new tree, and a valid submit ends the run with the value `order-demo` serves.
 * - Fields are found by label, never by node key, so a form's regenerated keys don't break the test;
 *   the demos' hosts (test/examples/form-builder.slow.test.ts) keep the key-level contract.
 */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import {
  type FormSession,
  type FormState,
  serveForm,
} from '../form-builder/renderer/form-session.ts';
import { NodeView } from '../form-builder/renderer/node-view.tsx';
import { type FormEvent, type FormNode, nodesOf } from '../form-builder/renderer/tree.ts';
import { jsonOf } from '../form-builder/renderer/value-text.ts';
import { type Sample, startOf } from './sample.ts';

/** FormBuilder's folder, where its scripts run. */
const formBuilder = fileURLToPath(new URL('..', import.meta.url));

/**
 * The samples by module, loaded only when served: a sample imports its built program, which the
 * file builds first. They are found as the app finds them (app.tsx).
 */
const samples = import.meta.glob<Sample>('./forms/*/*.app.ts', { import: 'sample' });

type Field = Extract<FormNode, { _type: 'Field' }>;
type Repeat = Extract<FormNode, { _type: 'Repeat' }>;
type Variant = Extract<FormNode, { _type: 'Variant' }>;

/** The sample forms built as `npm run FormBuilder:prepare` builds them, once for the file. */
beforeAll(() => {
  // npm finds the examples package above FormBuilder's folder, and puts its dependencies'
  // executables, `ista` among them, on the script's PATH.
  const run = spawnSync('npm', ['run', 'FormBuilder:prepare'], {
    cwd: formBuilder,
    encoding: 'utf8',
  });
  if (run.status !== 0) {
    throw new Error(`npm run FormBuilder:prepare ended ${run.status}: ${run.stderr}`);
  }
}, longTestTimeout);

/** The sample form `name`, started as the app starts it. */
async function served(name: string) {
  const load = samples[`./forms/${name}/${name}.app.ts`];
  if (load === undefined) {
    throw new Error(`no sample form ${name}`);
  }
  const sample = await load();
  return drive(serveForm(sample.program, startOf(sample)));
}

/** What a valid submit gave: the sample's start gives the form's whole value as JSON text. */
function submitted(state: FormState): unknown {
  if (state.kind !== 'submitted') {
    throw new Error(`the form is ${state.kind}`);
  }
  return JSON.parse(String(state.value));
}

/** Whether `state` is one an edit ends in: the form waiting for the user, or its run over. */
const settles = (state: FormState) =>
  state.kind === 'submitted' ||
  state.kind === 'failed' ||
  (state.kind === 'serving' && state.waiting);

/**
 * A session driven by a user: each `send` returns what the form shows once its edit is done, the
 * form waiting for the next (it may show several trees on the way).
 */
function drive(session: FormSession) {
  const settled = (): Promise<FormState> =>
    new Promise((resolve) => {
      const stop = session.subscribe(() => {
        if (settles(session.state())) {
          stop();
          resolve(session.state());
        }
      });
      if (settles(session.state())) {
        stop();
        resolve(session.state());
      }
    });
  return {
    session,
    /** The first tree shown. */
    started: async (): Promise<FormNode> => treeOf(await settled()),
    /** What the form shows after `event`. */
    send(event: FormEvent): Promise<FormState> {
      session.send(event);
      return settled();
    },
    /** The tree the form shows now. */
    tree: () => treeOf(session.state()),
  };
}

function treeOf(state: FormState): FormNode {
  if (state.kind !== 'serving') {
    throw new Error(`the form is ${state.kind}`);
  }
  return state.tree;
}

/** The first node of `tree` labelled `label`. */
function labelled(tree: FormNode, label: string): FormNode {
  const found = nodesOf(tree).find((node) => 'label' in node && node.label === label);
  if (found === undefined) {
    throw new Error(`the tree has no node labelled ${label}`);
  }
  return found;
}

const text = (value: unknown) => JSON.stringify(value);

/** The whole value the form shows now, as its last `show` gave it. */
function draftOf(state: FormState): unknown {
  if (state.kind !== 'serving') {
    throw new Error(`the form is ${state.kind}`);
  }
  return state.value;
}

/** The fields of every row of the repeat labelled `label` in `tree`, row by row. */
const rowFields = (tree: FormNode, label: string) =>
  (labelled(tree, label) as Repeat).rows.flatMap((row) =>
    nodesOf(row.node).filter((node) => node._type === 'Field'),
  );

const errorsOf = (tree: FormNode) => nodesOf(tree).flatMap((node) => node.errors);

/** What drawing `tree` gives, as markup. */
const drawn = (tree: FormNode) =>
  renderToStaticMarkup(createElement(NodeView, { node: tree, send: () => undefined }));

describe('the order form, served to a React renderer', { timeout: longTestTimeout }, () => {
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
    const [sku, qty] = rowFields(form.tree(), 'Items');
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

describe('the order form, drafted', { timeout: longTestTimeout }, () => {
  it("shows the form's whole value with each tree, before any submit", async () => {
    const form = await served('order');
    const country = labelled(await form.started(), 'Country') as Field;
    expect(draftOf(form.session.state())).toMatchObject({ country: null, city: null, items: [] });
    await form.send({ _type: 'Set', key: country.key, value: text('de') });
    const city = labelled(form.tree(), 'City') as Field;
    await form.send({ _type: 'Set', key: city.key, value: text('ber') });
    expect(draftOf(form.session.state())).toMatchObject({ country: 'de', city: 'ber', items: [] });
  });

  it('takes an emptied number field as unanswered again', async () => {
    const form = await served('order');
    await form.started();
    await form.send({ _type: 'AddRow', key: labelled(form.tree(), 'Items').key });
    const [, qty] = rowFields(form.tree(), 'Items');
    await form.send({ _type: 'Set', key: qty?.key ?? '', value: '2' });
    await form.send({
      _type: 'Set',
      key: qty?.key ?? '',
      value: jsonOf({ _type: 'Integer' }, '') ?? '',
    });
    expect(draftOf(form.session.state())).toMatchObject({ items: [{ qty: null }] });
    const [, shown] = rowFields(treeOf(await form.send({ _type: 'Submit' })), 'Items');
    expect(shown?.errors).toEqual(['Required']);
  });
});

describe('the supplier form, served to a React renderer', { timeout: longTestTimeout }, () => {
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
