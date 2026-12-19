/**
 * The Chat page: the person's chat, its views one after another (services' views, placed `Here`),
 * then what they can start; beside it, what waits on them (To do) and what they follow.
 *
 * - **The services are the chat's last item**, a row of buttons each starting one, as a chat offers
 *   what to ask next; a started service's view joins the thread above them.
 * - **Its parts are laid out by the page's box** (the kit's size classes): wide, the chat beside a
 *   column holding To do above Following; regular, the chat above To do and Following side by side;
 *   compact, one column.
 */

import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';
import type { MovedView } from '../../host/executor/messages.ts';
import { buttonClass } from '../../uikit/actions/button/button.tsx';
import { BadgeFrame } from '../../uikit/content/badge/badge.tsx';
import { EmptyStateFrame } from '../../uikit/content/empty-state/empty-state.tsx';
import { HEADINGS, HeadingText } from '../../uikit/content/heading/heading.tsx';
import { SIZE_CLASS } from '../../uikit/kit/styling/size-class.ts';
import { PageFrame } from '../../uikit/layout/page/page.tsx';
import type { Me } from './connect.ts';
import type { Screen } from './screen.ts';
import { ViewDrawing } from './view-drawing.tsx';

type Started = Me['services'][number];

const TITLE = 'Chat';
const STARTS = 'Start something';

export interface ChatPageProps {
  readonly screen: Screen;
  readonly here: readonly MovedView[];
  readonly todo: readonly MovedView[];
  readonly following: readonly MovedView[];
  readonly services: readonly Started[];
  readonly start: (service: Started) => Promise<unknown>;
}

/** Views one after another, each in a box of its own size class. */
function Views({
  screen,
  views,
}: {
  readonly screen: Screen;
  readonly views: readonly MovedView[];
}) {
  return views.map((view) => (
    <article className={SIZE_CLASS} key={view.name}>
      <ViewDrawing listed={view} name={view.name} screen={screen} />
    </article>
  ));
}

/** A titled part of the page, with how many views it holds and a line when it holds none. */
function Part({
  title,
  count,
  empty,
  children,
}: {
  readonly title: string;
  readonly count: number;
  readonly empty: string;
  readonly children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center gap-2">
        <HeadingText step={HEADINGS.group}>{title}</HeadingText>
        <BadgeFrame label={`${count}`} />
      </div>
      {count === 0 ? (
        <div className="rounded-lg border border-hairline border-dashed">
          <EmptyStateFrame icon="Inbox" title={empty} />
        </div>
      ) : (
        children
      )}
    </section>
  );
}

/** What the person can start, the chat's last item. */
function Starts({ services, start }: Pick<ChatPageProps, 'services' | 'start'>) {
  return (
    <div className="flex flex-col gap-2 pt-2">
      <p className="text-ink-3 text-sm">{STARTS}</p>
      <div className="flex flex-wrap gap-2">
        {services.map((service) => (
          <Button
            className={buttonClass('Secondary', 'Sm')}
            key={`${service.app}/${service.key}`}
            onPress={() => start(service)}
          >
            <Plus aria-hidden="true" className="size-[1.1em]" />
            <span title={service.description}>{service.title}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}

export function ChatPage(props: ChatPageProps) {
  return (
    <PageFrame
      description="What you started, what waits on you, and what you follow"
      title={<HeadingText step={HEADINGS.page}>{TITLE}</HeadingText>}
    >
      <div className="grid gap-6 @wide:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section
          aria-label={TITLE}
          className="flex min-w-0 flex-col gap-4 rounded-lg border border-hairline bg-chat-surface p-4"
        >
          <Views screen={props.screen} views={props.here} />
          <Starts services={props.services} start={props.start} />
        </section>
        <div className="grid content-start gap-6 @regular:grid-cols-2 @wide:grid-cols-1">
          <Part count={props.todo.length} empty="Nothing waits on you" title="To do">
            <Views screen={props.screen} views={props.todo} />
          </Part>
          <Part count={props.following.length} empty="You follow nothing yet" title="Following">
            <Views screen={props.screen} views={props.following} />
          </Part>
        </div>
      </div>
    </PageFrame>
  );
}
