/**
 * A view as the page draws it: what it last sent the screen, and the modal over it, as its output
 * says (`covered`, uikit/kit/screen.schema.ts): the modal's own view in the kit's dialog, opened, edited
 * and pressed as any view, closed by `Dismissed`. A modal may open one of its own.
 */

import { useEffect, useSyncExternalStore } from 'react';
import type { MovedView } from '../../host/executor/messages.ts';
import { DrawingView } from '../../uikit/drawing.tsx';
import { ListedTitle } from '../../uikit/layout/page/listed-title.ts';
import { DialogFrame } from '../../uikit/overlays/dialog-frame.tsx';
import { listingOf } from './places.ts';
import type { Covering, Screen } from './screen.ts';

/**
 * The view `name` drawn as it last sent the screen, and the modal over it; opened when shown and
 * whenever `listed` changes (the browser listing its views again).
 */
export function ViewDrawing({
  screen,
  name,
  listed,
}: {
  readonly screen: Screen;
  readonly name: string;
  readonly listed?: unknown;
}) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new listing (the browser reconnected) opens the view again, for fresh props.
  useEffect(() => screen.open(name), [screen, name, listed]);
  const output = useSyncExternalStore(screen.subscribe, () => screen.output(name));
  return (
    <>
      <DrawingView
        actions={{
          edit: (node, value) => screen.edit(name, node, value),
          press: (node) => screen.press(name, node),
        }}
        drawing={output?.drawing ?? null}
      />
      {output?.covered ? <Modal covering={output.covered} screen={screen} /> : null}
    </>
  );
}

/**
 * A view the platform lists, drawn under the title it is listed under (`ListedTitle`), which the
 * kit's Page shows when the view writes none: a page's title is written once, in its registration.
 */
export function ListedViewDrawing({
  screen,
  view,
}: {
  readonly screen: Screen;
  readonly view: MovedView;
}) {
  return (
    <ListedTitle.Provider value={listingOf(view).title}>
      <ViewDrawing listed={view} name={view.name} screen={screen} />
    </ListedTitle.Provider>
  );
}

/** A modal view, in the kit's dialog: its own drawing as the body, its close dismissing it. */
function Modal({ screen, covering }: { readonly screen: Screen; readonly covering: Covering }) {
  return (
    <DialogFrame
      actions={[]}
      description={covering.description}
      onClose={() => screen.dismiss(covering.view)}
      open={true}
      size={covering.size._type}
      title={covering.title}
    >
      <ViewDrawing name={covering.view} screen={screen} />
    </DialogFrame>
  );
}
