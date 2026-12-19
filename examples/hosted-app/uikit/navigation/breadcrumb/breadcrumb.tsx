/** A crumb's view: a link while pressing it goes somewhere, plain text otherwise (the current page). */

import { Link } from 'react-aria-components';
import { focusRing } from '../../actions/button/button.tsx';
import { uiOf } from '../../kit/ui.ts';
import { breadcrumb } from './breadcrumb.schema.ts';

export const breadcrumbUi = uiOf(breadcrumb, {
  view: ({ label, press }) =>
    press === null ? (
      <span className="text-ink-1">{label}</span>
    ) : (
      <Link
        className={`cursor-pointer rounded-(--radius) text-ink-2 underline-offset-2 data-hovered:text-ink-1 data-hovered:underline ${focusRing}`}
        onPress={press}
      >
        {label}
      </Link>
    ),
  text: ({ label }) => label,
});
