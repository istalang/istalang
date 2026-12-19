/** An avatar group's view: its first `max` Avatars overlapping, then how many more as "+n". */

import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import { avatarGroup } from './avatar-group.schema.ts';

function AvatarGroupView({ max, avatars }: Drawn<typeof avatarGroup>) {
  const shown = avatars.slice(0, Math.max(0, Number(max)));
  const more = avatars.length - shown.length;
  return (
    <span className="inline-flex items-center -space-x-2 [&>*]:rounded-full [&>*]:ring-2 [&>*]:ring-canvas">
      {elementsOf(shown)}
      {more > 0 ? (
        <span className="inline-flex size-8 items-center justify-center rounded-full bg-surface-container-high font-semibold text-ink-2 text-xs">
          {`+${more}`}
        </span>
      ) : null}
    </span>
  );
}

export const avatarGroupUi = uiOf(avatarGroup, {
  view: (props) => <AvatarGroupView {...props} />,
  text: readsAsNothing,
});
