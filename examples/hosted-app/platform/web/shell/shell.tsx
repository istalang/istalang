/**
 * The platform's frame around a person's page (the design's AppShell): its brand, its menu and the
 * signed-in person, beside the page.
 *
 * - **The window decides its form**, as the design's AppShell is the one part that reads the window:
 *   a sidebar from `md` (232 wide, so a tablet's page keeps a regular box), and below it a top bar
 *   whose menu opens as a drawer.
 * - **The menu is the Chat first, then each app's pages under its title**; the current one is
 *   highlighted. Services aren't in it: they start from the chat (chat-page.tsx).
 * - **The page beside it shows on the stage** (stage.tsx): a card over a backdrop, the size-class
 *   container its contents read, as the design's AppShell's main area is the Page's container.
 * - **Every animation in it is paced by the kit's tokens** (uikit/kit/styling/motion.ts), its
 *   stage and the kit's views alike.
 * - **The theme is its one state** (`useTheme`), shown by the toggle in the sidebar and the drawer
 *   alike.
 * - **The theme toggle sits beside the person**, both being about who looks at the page and how.
 * - **The person is the shell's user slot**, at the sidebar's (and the drawer's) foot: picking
 *   another connects as them (app.tsx), the mock platform's sign-in. One picker is drawn at a time.
 */

import { LayoutGrid, Menu as MenuIcon, MessagesSquare, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button, Dialog, Modal, ModalOverlay } from 'react-aria-components';
import { focusRing } from '../../../uikit/actions/button/button.tsx';
import { initialsOf } from '../../../uikit/content/avatar/avatar.tsx';
import type { Member } from '../../installation/installation.ts';
import { Stage } from './stage.tsx';
import { type Theme, useTheme } from './theme.ts';
import { ThemeToggle } from './theme-toggle.tsx';

/** The platform's name, in the brand slot. */
const BRAND = 'Hosted apps';

/** What the page shows: the chat, or one app's page. */
export type Current =
  | { readonly kind: 'Chat' }
  | { readonly kind: 'Page'; readonly app: string; readonly key: string };

/** A page the menu lists, under its app. */
interface MenuPage {
  readonly app: string;
  readonly key: string;
  readonly title: string;
}

export interface ShellProps {
  readonly apps: readonly { readonly app: string; readonly title: string }[];
  readonly pages: readonly MenuPage[];
  readonly current: Current;
  readonly open: (current: Current) => void;
  /** How many views wait in To do, the Chat item's count. */
  readonly waiting: number;
  readonly notices: readonly string[];
  readonly people: readonly Member[];
  readonly person: string;
  readonly pick: (person: string) => void;
  readonly children: ReactNode;
}

/** What names the page `current` shows, which the stage changes pages by. */
const openedOf = (current: Current) =>
  current.kind === 'Chat' ? 'Chat' : `${current.app}/${current.key}`;

const isCurrent = (current: Current, page: MenuPage) =>
  current.kind === 'Page' && current.app === page.app && current.key === page.key;

function NavItem({
  label,
  active,
  onPress,
  icon,
  count = 0,
}: {
  readonly label: string;
  readonly active: boolean;
  readonly onPress: () => void;
  readonly icon?: ReactNode;
  readonly count?: number;
}) {
  return (
    <Button
      aria-current={active ? 'page' : false}
      className={`flex h-9.5 w-full shrink-0 cursor-pointer items-center gap-2.5 rounded-(--radius) px-2.5 text-start font-medium text-row transition-colors ${focusRing} ${active ? 'bg-shell-current text-shell-ink' : 'text-shell-ink-2 hover:bg-shell-hover hover:text-shell-ink'}`}
      onPress={onPress}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count === 0 ? null : (
        <span className="rounded-full bg-shell-chip px-1.75 font-semibold text-badge text-shell-ink">
          {count}
        </span>
      )}
    </Button>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-2 pb-4 font-bold text-lg text-shell-ink">
      <span className="grid size-6.5 place-items-center rounded-(--radius-sm) bg-accent text-accent-fg">
        <LayoutGrid aria-hidden="true" className="size-4" />
      </span>
      {BRAND}
    </div>
  );
}

/** The menu: the Chat, then each app's pages under its title; `done` closes a drawer it sits in. */
function Nav({ props, done }: { readonly props: ShellProps; readonly done: () => void }) {
  const open = (current: Current) => {
    props.open(current);
    done();
  };
  const titled = props.apps.filter(({ app }) => props.pages.some((page) => page.app === app));
  return (
    <nav aria-label="Pages" className="flex flex-col gap-1">
      <NavItem
        active={props.current.kind === 'Chat'}
        count={props.waiting}
        icon={<MessagesSquare aria-hidden="true" className="size-4.5" />}
        label="Chat"
        onPress={() => open({ kind: 'Chat' })}
      />
      {titled.map(({ app, title }) => (
        <section aria-label={title} className="mt-4 flex flex-col gap-1" key={app}>
          <h2 className="px-2.5 pb-1 font-mono text-caption text-shell-ink-3 uppercase tracking-wider">
            {title}
          </h2>
          {props.pages
            .filter((page) => page.app === app)
            .map((page) => (
              <NavItem
                active={isCurrent(props.current, page)}
                key={page.key}
                label={page.title}
                onPress={() => open({ kind: 'Page', app: page.app, key: page.key })}
              />
            ))}
        </section>
      ))}
    </nav>
  );
}

/** The signed-in person, picked from the installation's members. */
function PersonPicker({ props }: { readonly props: ShellProps }) {
  const name = props.people.find(({ id }) => id === props.person)?.name ?? props.person;
  return (
    <label className="relative flex cursor-pointer items-center gap-2.5 rounded-(--radius) px-1.5 py-2 text-row text-shell-ink-2 hover:bg-shell-hover has-focus-visible:ring-3 has-focus-visible:ring-focus-ring">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-shell-chip font-semibold text-shell-ink text-xs">
        {initialsOf(name)}
      </span>
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <select
        aria-label="Person"
        className="absolute inset-0 cursor-pointer opacity-0"
        onChange={(event) => props.pick(event.target.value)}
        value={props.person}
      >
        {props.people.map(({ id, name: named }) => (
          <option key={id} value={id}>
            {named}
          </option>
        ))}
      </select>
    </label>
  );
}

function Notices({ notices }: { readonly notices: readonly string[] }) {
  return notices.map((notice) => (
    <p className="px-2.5 text-shell-ink-3 text-xs" key={notice}>
      {notice}
    </p>
  ));
}

/** What the sidebar and the drawer hold: the brand, the menu, then the notices and the person. */
function SideContent({
  props,
  theme,
  done,
}: {
  readonly props: ShellProps;
  readonly theme: Theme;
  readonly done: () => void;
}) {
  return (
    <>
      <Nav done={done} props={props} />
      <div className="mt-auto flex flex-col gap-2 pt-4">
        <Notices notices={props.notices} />
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <PersonPicker props={props} />
          </div>
          <ThemeToggle theme={theme} />
        </div>
      </div>
    </>
  );
}

/** Below `md`: a top bar, its menu a drawer from the start edge, holding what the sidebar does. */
function TopBar({ props, theme }: { readonly props: ShellProps; readonly theme: Theme }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <header className="sticky top-0 z-10 flex h-13 items-center gap-2 bg-shell px-2 md:hidden">
      <Button
        aria-label="Menu"
        className={`grid size-10 cursor-pointer place-items-center rounded-(--radius) text-shell-ink hover:bg-shell-hover ${focusRing}`}
        onPress={() => setOpen(true)}
      >
        <MenuIcon aria-hidden="true" className="size-5" />
      </Button>
      <span className="font-bold text-shell-ink">{BRAND}</span>
      <ModalOverlay
        className="fixed inset-0 z-50 bg-(--scrim) data-entering:animate-[appBackdrop_var(--dur)] motion-reduce:animate-none"
        isDismissable={true}
        isOpen={open}
        onOpenChange={setOpen}
      >
        <Modal className="fixed inset-y-0 start-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-shell p-3 outline-none">
          <Dialog aria-label="Menu" className="flex flex-1 flex-col gap-1 outline-none">
            <div className="flex items-start justify-between">
              <Brand />
              <Button
                aria-label="Close the menu"
                className={`grid size-9 cursor-pointer place-items-center rounded-(--radius) text-shell-ink-2 hover:bg-shell-hover ${focusRing}`}
                onPress={close}
              >
                <X aria-hidden="true" className="size-4.5" />
              </Button>
            </div>
            <SideContent done={close} props={props} theme={theme} />
          </Dialog>
        </Modal>
      </ModalOverlay>
    </header>
  );
}

export function Shell(props: ShellProps) {
  const theme = useTheme();
  return (
    <div className="flex min-h-dvh flex-col bg-canvas md:flex-row">
      <aside className="sticky top-0 hidden h-dvh w-58 shrink-0 flex-col gap-1 overflow-y-auto bg-shell px-3 py-4 md:flex">
        <Brand />
        <SideContent done={() => undefined} props={props} theme={theme} />
      </aside>
      <TopBar props={props} theme={theme} />
      <main className="flex min-w-0 flex-1 flex-col">
        <Stage opened={openedOf(props.current)}>{props.children}</Stage>
      </main>
    </div>
  );
}
