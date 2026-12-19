/**
 * What a component's schema promises its two sides. Its ista takes exactly the props it declares,
 * children the one trailing block (`defineComponent` refuses a second, or one not last), so a
 * prop deleted from a schema is a compile error where an ista view still passes it; its React view is typed from the same props, so a view still reading a
 * deleted prop fails typecheck (`tsc -p examples`, which also holds `@ts-expect-error` lines to
 * being errors). A schema the kit can't express is refused by the generator, never silently
 * written.
 */

import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { componentModule } from './generate.ts';
import { action, children } from './props.ts';
import { defineComponent } from './schema.ts';
import { uiOf } from './ui.ts';

const withTone = defineComponent('Chip', { label: z.string(), tone: z.string().default('Plain') });
const withoutTone = defineComponent('Chip', { label: z.string() });

describe("a component's generated ista", () => {
  it('takes exactly the props its schema declares, so a deleted prop is gone from struct and constructor', () => {
    const before = componentModule('content', withTone).text;
    const after = componentModule('content', withoutTone).text;
    expect(before).toContain('tone');
    expect(after).not.toContain('tone');
    expect(after).toContain('fn chip(label: Reactive<String>) -> Node<Never>');
  });

  it('takes its children as the constructor trailing block, after the other props', () => {
    const { text } = componentModule(
      'layout',
      defineComponent('Box', { title: z.string(), inner: children() }),
    );
    expect(text).toContain('fn box<E: Inert = Never>(title: Reactive<String>, inner: fn()');
  });

  it('refuses a second children prop, or one not last: one block trails a constructor', () => {
    expect(() => defineComponent('Two', { a: children(), b: children() })).toThrow();
    expect(() => defineComponent('Early', { inner: children(), title: z.string() })).toThrow();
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

  it('is given an action as a press and children as drawn children', () => {
    const ui = uiOf(defineComponent('Pane', { go: action(), inside: children() }), {
      view: ({ go, inside }) => {
        const press: () => void = go;
        const first: string | undefined = inside[0]?.path;
        return `${String(press)}${first}`;
      },
      text: () => '',
    });
    expect(ui.view).toBeDefined();
  });
});
