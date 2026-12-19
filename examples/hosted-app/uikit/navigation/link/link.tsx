/**
 * A link's view: the secondary ink, always underlined (the design's link), darker on hover; `href` navigates (an external one in a new
 * tab, with an arrow), else its press acts. react-aria's link, so either is pressed by keyboard too.
 */

import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-aria-components';
import { focusRing } from '../../actions/button/button.tsx';
import { uiOf } from '../../kit/ui.ts';
import { link } from './link.schema.ts';

export const linkUi = uiOf(link, {
  view: ({ text, href, press, external }) => (
    <Link
      className={`inline-flex w-fit cursor-pointer items-center gap-0.5 rounded-sm text-ink-2 underline decoration-1 underline-offset-3 hover:text-ink-1 ${focusRing}`}
      {...(href === null ? {} : { href })}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      {...(press === null ? {} : { onPress: press })}
    >
      {text}
      {external ? <ArrowUpRight aria-hidden="true" className="size-[1em]" /> : null}
    </Link>
  ),
  text: ({ text }) => `[${text}]`,
});
