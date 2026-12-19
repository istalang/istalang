/**
 * A heading's view, and the one heading scale every titled container draws with: a page's title
 * (level 1, smaller in a compact pane), a section's (2), a card's or a group's (3). Long titles
 * wrap, never truncate. A Heading's level outside 1–3 draws as the nearest of them (kit/steps.ts).
 */

import type { ReactNode } from 'react';
import { stepOf } from '../../kit/steps.ts';
import { uiOf } from '../../kit/ui.ts';
import { heading } from './heading.schema.ts';

interface Step {
  readonly tag: 'h1' | 'h2' | 'h3';
  readonly size: string;
}

/** The scale, by what each step titles. */
export const HEADINGS = {
  page: { tag: 'h1', size: 'font-display text-xl @regular:text-2xl' },
  section: { tag: 'h2', size: 'font-display text-lg' },
  group: { tag: 'h3', size: 'text-row' },
} as const satisfies Readonly<Record<string, Step>>;

/** The scale in level order. */
const LEVELS: readonly [Step, ...Step[]] = [HEADINGS.page, HEADINGS.section, HEADINGS.group];

/** A title at `step` of the scale, as Heading, Page, Section and Card draw theirs. */
export function HeadingText({
  step: { tag: Tag, size },
  children,
}: {
  readonly step: Step;
  readonly children: ReactNode;
}) {
  return <Tag className={`text-pretty font-semibold text-ink-1 ${size}`}>{children}</Tag>;
}

export const headingUi = uiOf(heading, {
  view: ({ text, level }) => <HeadingText step={stepOf(LEVELS, level)}>{text}</HeadingText>,
  text: ({ text, level }) => `${'#'.repeat(LEVELS.indexOf(stepOf(LEVELS, level)) + 1)} ${text}`,
});
