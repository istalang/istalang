/**
 * A form's view: its form-wide errors above, in the danger tone; its fields in one column, or two
 * from a regular box up (one in a compact box, whatever `columns` says), a field spanning `Full`
 * taking the row; its actions below, on the actions row. `columns` past the kit's two is drawn as
 * two, since the renderer draws whatever a view gives.
 */

import { ActionsRow } from '../../actions/actions-row.tsx';
import { uiOf } from '../../kit/ui.ts';
import { spansRow } from '../../values/span/span.ts';
import { toneColours } from '../../values/tone/tone.ts';
import { form } from './form.schema.ts';

const danger = toneColours.Danger;

function Errors({ errors }: { readonly errors: readonly string[] }) {
  if (errors.length === 0) {
    return null;
  }
  return (
    <ul
      className={`flex flex-col gap-1 rounded-xl border px-4 py-3 text-row ${danger.wash} ${danger.border} ${danger.text}`}
      role="alert"
    >
      {errors.map((error) => (
        <li key={error}>{error}</li>
      ))}
    </ul>
  );
}

export const formUi = uiOf(form, {
  view: ({ columns, errors, actions, children }) => {
    const twoColumns = columns >= 2n;
    return (
      <div className="flex flex-col gap-4">
        <Errors errors={errors} />
        <div className={`grid gap-4 ${twoColumns ? '@regular:grid-cols-2' : ''}`}>
          {children.map((child) => (
            <div
              className={twoColumns && spansRow(child) ? '@regular:col-span-2' : undefined}
              key={child.path}
            >
              {child.element}
            </div>
          ))}
        </div>
        <ActionsRow buttons={actions} />
      </div>
    );
  },
  text: ({ errors }) => errors.map((error) => `! ${error}`).join(' | '),
});
