/**
 * A heading's view, and the one heading scale every titled container draws with (the kit's type
 * scale, styles/kit.css): a page's title (level 1) and a section's (2), each smaller in a compact
 * box, a card's or a group's (3, just above body text), each with the
 * mark it reads as in text (`#` to `###`, `titleText`). Long titles wrap, never truncate. A
 * Heading's level outside 1–3 draws as the nearest of them (kit/steps.ts).
 */

import type { ReactNode } from 'react';
import { stepOf } from '../../kit/steps.ts';
import { uiOf } from '../../kit/ui.ts';
import { heading } from './heading.schema.ts';

interface Step {
  readonly tag: 'h1' | 'h2' | 'h3';
  readonly size: string;
  readonly mark: string;
}

/** The scale, by what each step titles. */
export const HEADINGS = {
  page: {
    tag: 'h1',
    size: 'font-bold font-display text-heading-1-compact tracking-tight @regular:text-heading-1',
    mark: '#',
  },
  section: {
    tag: 'h2',
    size: 'font-bold font-display text-heading-2-compact @regular:text-heading-2',
    mark: '##',
  },
  group: { tag: 'h3', size: 'font-semibold text-heading-3', mark: '###' },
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
  return <Tag className={`text-pretty text-ink-1 ${size}`}>{children}</Tag>;
}

/** A title at `step` read as text: its mark, then the title; nothing when there is no title. */
export const titleText = (step: Step, title: string | null) =>
  title === null ? '' : `${step.mark} ${title}`;

export const headingUi = uiOf(heading, {
  view: ({ text, level }) => <HeadingText step={stepOf(LEVELS, level)}>{text}</HeadingText>,
  text: ({ text, level }) => titleText(stepOf(LEVELS, level), text),
});
