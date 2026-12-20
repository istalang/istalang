/**
 * What a component's schema promises its two sides. Its ista takes exactly the props it declares,
 * one nested prop at most as the trailing block (`defineComponent` refuses a second, or one not
 * last), the others named, so a prop
 * deleted from a schema is a compile error where an ista view still passes it; its React view is
 * typed from the same props, so a view still reading a deleted prop fails typecheck (`tsc -p
 * examples`, which also holds `@ts-expect-error` lines to being errors). A schema the kit can't
 * express is refused, never silently written.
 */

import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { action, editable, nested } from '../props.ts';
import { defineComponent, type Props } from '../schema.ts';
import { uiOf } from '../ui.ts';
import { componentModule } from './generate.ts';

/** Component `name` with a stand-in help, a line per prop, which these rules don't read. */
const component = <const N extends string, const P extends Props>(name: N, props: P) =>
  defineComponent(name, props, {
    doc: {
      shows: name,
      behaves: name,
      use: name,
      props: Object.fromEntries(Object.keys(props).map((key) => [key, key])) as Record<
        keyof P,
        string
      >,
    },
  });

const withTone = component('Chip', { label: z.string(), tone: z.string().default('Plain') });
const withoutTone = component('Chip', { label: z.string() });

describe("a component's generated ista", () => {
  it('takes exactly the props its schema declares, so a deleted prop is gone from struct and constructor', () => {
    const before = componentModule('content', withTone).text;
    const after = componentModule('content', withoutTone).text;
    expect(before).toContain('tone');
    expect(after).not.toContain('tone');
    expect(after).toContain('fn chip(label: Reactive<String>) -> Node<Never>');
  });

  it('takes its trailing nested prop as the constructor trailing block, after the other props', () => {
    const { text } = componentModule(
      'layout',
      component('Box', { title: z.string(), inner: nested({ trailing: true }) }),
    );
    expect(text).toContain('fn box<E: Inert = Never>(title: Reactive<String>, inner: fn()');
  });

  it('takes a nested prop that does not trail as a named parameter, empty by default', () => {
    const { text } = componentModule(
      'layout',
      component('Box', { actions: nested(), inner: nested({ trailing: true }) }),
    );
    expect(text).toContain('actions: Children<Node<E>> = none');
    expect(text).toContain('actions: flatten(actions)');
  });

  it('takes the props without a default before those with one, as ista requires', () => {
    const { text } = componentModule(
      'content',
      component('Pick', { shown: z.boolean().default(true), label: z.string() }),
    );
    expect(text).toContain('fn pick(label: Reactive<String>, shown: Reactive<Bool> = true)');
  });

  it('takes an optional bind or action as none by default', () => {
    const { text } = componentModule(
      'content',
      component('Pick', {
        picked: editable(z.string(), { optional: true }),
        go: action({ optional: true }),
      }),
    );
    expect(text).toContain('picked: Editable<String>? = none');
    expect(text).toContain('go: Action<E>? = none');
  });

  it('binds a value that may be none as an optional type', () => {
    const { text } = componentModule(
      'inputs',
      component('Pick', { picked: editable(z.string().nullable()) }),
    );
    expect(text).toContain('picked: Editable<String?>');
  });

  it('refuses an optional bind of a value that may be none: both would cross as null', () => {
    expect(() =>
      component('Pick', { picked: editable(z.string().nullable(), { optional: true }) }),
    ).toThrow();
  });

  it('refuses a second trailing nested prop, or one not last: one block trails a constructor', () => {
    const trailing = () => nested({ trailing: true });
    expect(() => component('Two', { a: trailing(), b: trailing() })).toThrow();
    expect(() => component('Early', { inner: trailing(), title: z.string() })).toThrow();
  });
});

describe("a component's React view", () => {
  it('is typed by its schema: a view reading a prop the schema lacks fails typecheck', () => {
    const ui = uiOf(withoutTone, {
      // @ts-expect-error `tone` is no prop of this schema, as when it is deleted from it.
      view: ({ label, tone }) => `${label}${tone}`,
      text: ({ label }) => label,
    });
    expect(ui.component).toBe(withoutTone);
  });

  it('is given an action as a press and nested components as drawn children', () => {
    const ui = uiOf(component('Pane', { go: action(), inside: nested({ trailing: true }) }), {
      view: ({ go, inside }) => {
        const press: () => void = go;
        const first: string | undefined = inside[0]?.path;
        return `${String(press)}${first}`;
      },
      text: () => '',
    });
    expect(ui.view).toBeDefined();
  });

  it('is given an optional bind or action as possibly null', () => {
    const ui = uiOf(
      component('Pane', {
        picked: editable(z.string(), { optional: true }),
        go: action({ optional: true }),
      }),
      {
        view: ({ picked, go }) => {
          // @ts-expect-error An optional bind may be left out: null, so it can't be read unchecked.
          const value: string = picked.value;
          const press: (() => void) | null = go;
          return `${value}${String(press)}`;
        },
        text: () => '',
      },
    );
    expect(ui.view).toBeDefined();
  });
});
